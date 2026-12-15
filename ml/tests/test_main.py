"""Tests for the recommendation service, using a tiny in-test model (no USDA data, no pickles)."""

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient
from sklearn.neighbors import NearestNeighbors
from sklearn.preprocessing import StandardScaler

from ml import main
from ml.main import (
    CAT_COLS,
    FEATURE_COLS,
    NUTRIENT_COLS,
    RecommendRequest,
    build_exclusion_mask,
    build_query_vector,
)

FOODS = pd.DataFrame(
    [
        # name, category, calories, protein_g, carbs_g, fat_g, fiber_g, sodium_mg
        ("Chicken breast, roasted", "Poultry Products", 165, 31, 0, 3.6, 0, 74),
        ("Beef steak, grilled", "Beef Products", 250, 26, 0, 15, 0, 60),
        ("Cheddar cheese", "Dairy and Egg Products", 400, 25, 1, 33, 0, 620),
        ("Peanut butter", "Legumes and Legume Products", 588, 25, 20, 50, 6, 430),
        ("Almonds", "Nut and Seed Products", 579, 21, 22, 50, 12.5, 1),
        ("Brown rice, cooked", "Cereal Grains and Pasta", 112, 2.3, 24, 0.8, 1.8, 5),
        ("Broccoli, steamed", "Vegetables and Vegetable Products", 35, 2.4, 7, 0.4, 3.3, 41),
    ],
    columns=["name", "category", *NUTRIENT_COLS],
)
ALL_NAMES = set(FOODS["name"])
MEAT = {"Chicken breast, roasted", "Beef steak, grilled"}
VEGAN_EXCLUDED = MEAT | {"Cheddar cheese"}


def feature_matrix(foods: pd.DataFrame) -> np.ndarray:
    """Nutrients plus one-hot categories, in FEATURE_COLS order."""
    categories = np.array(
        [[float(category == col.removeprefix("cat_")) for col in CAT_COLS] for category in foods["category"]]
    )
    return np.hstack([foods[NUTRIENT_COLS].values, categories])


@pytest.fixture
def loaded(monkeypatch):
    """Put a model fitted on FOODS into the service state, as startup would."""
    scaler = StandardScaler().fit(feature_matrix(FOODS))
    model = NearestNeighbors(metric="cosine", algorithm="brute").fit(scaler.transform(feature_matrix(FOODS)))
    monkeypatch.setattr(main.state, "food_index", FOODS)
    monkeypatch.setattr(main.state, "scaler", scaler)
    monkeypatch.setattr(main.state, "model", model)


@pytest.fixture
def client():
    # Not used as a context manager, so the startup hook that loads pickles from disk never runs.
    return TestClient(main.app)


def rated(rating, calories=0.0, protein=0.0, carbs=0.0, fat=0.0):
    return {"name": "meal", "rating": rating, "nutrition": {"calories": calories, "protein": protein, "carbs": carbs, "fat": fat}}


def query(**fields):
    return build_query_vector(RecommendRequest(**fields))


class TestBuildQueryVector:
    def test_without_ratings_targets_a_third_of_daily_calories_and_nothing_else(self):
        vector = query(caloric_target=1800)

        expected = np.zeros(len(FEATURE_COLS))
        expected[0] = 600
        np.testing.assert_array_equal(vector, expected)

    def test_ignores_meals_rated_below_four(self):
        vector = query(caloric_target=1800, rated_meals=[rated(3, calories=900, protein=50)])

        np.testing.assert_array_equal(vector, query(caloric_target=1800))

    def test_blends_half_and_half_with_a_high_rated_meal(self):
        vector = query(caloric_target=1800, rated_meals=[rated(5, calories=800, protein=30, carbs=50, fat=20)])

        np.testing.assert_array_equal(vector[:4], [700, 15, 25, 10])
        assert not vector[4:].any()

    def test_weights_high_rated_meals_by_their_rating(self):
        # weights 4/9 and 5/9 → profile protein 4 + 10 = 14, then halved by the blend
        vector = query(caloric_target=1800, rated_meals=[rated(4, protein=9), rated(5, protein=18)])

        assert vector[1] == pytest.approx(7)


@pytest.mark.usefixtures("loaded")
class TestBuildExclusionMask:
    @pytest.mark.parametrize(
        "restrictions, allergies, excluded",
        [
            ([], [], set()),
            (["vegetarian"], [], MEAT),
            (["vegan"], [], VEGAN_EXCLUDED),
            (["Vegan"], [], VEGAN_EXCLUDED),
            (["keto"], [], set()),
            ([], ["peanut"], {"Peanut butter"}),
            ([], ["ALMOND"], {"Almonds"}),
            (["vegetarian"], ["rice"], MEAT | {"Brown rice, cooked"}),
        ],
    )
    def test_excludes_restricted_categories_and_allergen_names(self, restrictions, allergies, excluded):
        mask = build_exclusion_mask(
            RecommendRequest(caloric_target=2000, dietary_restrictions=restrictions, allergies=allergies)
        )

        assert set(FOODS["name"][mask]) == excluded


class TestHealth:
    def test_is_503_until_the_model_is_loaded(self, client):
        response = client.get("/health")

        assert response.status_code == 503
        assert response.json() == {"status": "loading"}

    @pytest.mark.usefixtures("loaded")
    def test_is_ok_once_the_model_is_loaded(self, client):
        response = client.get("/health")

        assert response.status_code == 200
        assert response.json() == {"status": "ok"}


@pytest.mark.usefixtures("loaded")
class TestRecommend:
    def test_returns_top_n_foods_with_their_nutrition(self, client):
        response = client.post("/recommend", json={"caloric_target": 2000, "top_n": 3})

        assert response.status_code == 200
        foods = response.json()
        assert len(foods) == 3
        for food in foods:
            row = FOODS[FOODS["name"] == food["name"]].iloc[0]
            assert food == {
                "name": row["name"],
                "category": row["category"],
                "calories": row["calories"],
                "protein_g": row["protein_g"],
                "carbs_g": row["carbs_g"],
                "fat_g": row["fat_g"],
                "fiber_g": row["fiber_g"],
            }

    def test_returns_every_allowed_food_once_and_no_excluded_ones(self, client):
        response = client.post(
            "/recommend",
            json={"caloric_target": 2000, "top_n": 50, "dietary_restrictions": ["vegan"], "allergies": ["peanut"]},
        )

        assert response.status_code == 200
        names = [food["name"] for food in response.json()]
        assert sorted(names) == sorted(ALL_NAMES - VEGAN_EXCLUDED - {"Peanut butter"})

    def test_is_422_when_every_food_is_excluded(self, client):
        allergies = sorted(ALL_NAMES)

        response = client.post("/recommend", json={"caloric_target": 2000, "allergies": allergies})

        assert response.status_code == 422

    @pytest.mark.parametrize(
        "body",
        [
            pytest.param({}, id="missing caloric_target"),
            pytest.param({"caloric_target": 0}, id="caloric_target not positive"),
            pytest.param({"caloric_target": "lots"}, id="caloric_target not a number"),
            pytest.param({"caloric_target": 2000, "top_n": 0}, id="top_n below 1"),
            pytest.param({"caloric_target": 2000, "top_n": 51}, id="top_n above 50"),
            pytest.param({"caloric_target": 2000, "allergies": "peanut"}, id="allergies not a list"),
            pytest.param({"caloric_target": 2000, "rated_meals": [rated(6)]}, id="rating above 5"),
        ],
    )
    def test_rejects_an_invalid_request_with_422(self, client, body):
        response = client.post("/recommend", json=body)

        assert response.status_code == 422
