"""Tests for fitting the recommender from the feature matrix, on a handful of hand-made foods."""

import pickle

import pandas as pd
import pytest

from ml import train

FEATURES = pd.DataFrame(
    {
        "fdc_id": [1, 2, 3],
        "description": ["Chicken breast", "Broccoli", "Mystery stew"],
        "calories": [165.0, 35.0, 220.0],
        "protein_g": [31.0, 2.4, 10.0],
        "carbs_g": [0.0, 7.0, 15.0],
        "fat_g": [3.6, 0.4, 9.0],
        "fiber_g": [0.0, 3.3, 2.0],
        "sodium_mg": [74.0, 41.0, 300.0],
        "cat_Poultry Products": [True, False, False],
        "cat_Vegetables": [False, True, False],
    }
)
FEATURE_COLS = [*train.NUTRIENT_COLS, "cat_Poultry Products", "cat_Vegetables"]
MEAN_CALORIES = FEATURES["calories"].mean()


def test_food_index_keeps_raw_values_and_recovers_category_names():
    index = train.build_food_index(FEATURES)
    assert index["name"].tolist() == ["Chicken breast", "Broccoli", "Mystery stew"]
    assert index["category"].tolist() == ["Poultry Products", "Vegetables", "Unknown"]
    assert index["calories"].tolist() == [165.0, 35.0, 220.0]
    assert list(index.columns) == ["fdc_id", "name", "category", *train.NUTRIENT_COLS]


def test_fit_model_scales_nutrients_then_categories():
    model, scaler = train.fit_model(FEATURES)
    assert scaler.n_features_in_ == len(FEATURE_COLS)
    assert scaler.mean_[0] == pytest.approx(MEAN_CALORIES)
    assert model.n_neighbors == train.N_NEIGHBORS
    assert model.metric == "cosine"


def test_fit_model_finds_the_food_itself_as_its_nearest_neighbor():
    model, scaler = train.fit_model(FEATURES)
    query = scaler.transform(FEATURES[FEATURE_COLS].astype(float).values)
    _, nearest = model.kneighbors(query, n_neighbors=1)
    assert nearest.ravel().tolist() == [0, 1, 2]


def test_main_writes_model_scaler_and_food_index(tmp_path):
    FEATURES.to_pickle(tmp_path / "food_features.pkl")

    train.main(tmp_path)

    def load(name):
        return pickle.loads((tmp_path / f"{name}.pkl").read_bytes())

    assert load("food_index")["name"].tolist() == FEATURES["description"].tolist()
    assert load("scaler").mean_[0] == pytest.approx(MEAN_CALORIES)
    assert load("recommender").n_samples_fit_ == len(FEATURES)
