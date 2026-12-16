"""Tests for the USDA CSV → feature-matrix step, on a handful of hand-made rows."""

import pandas as pd
import pytest

from ml import preprocess

ENERGY, ATWATER_GENERAL, ATWATER_SPECIFIC = 1008, 2047, 2048
PROTEIN, FAT, VITAMIN_C = 1003, 1004, 1162
POULTRY, BEVERAGES, UNLISTED = 5, 14, 99

FOOD = pd.DataFrame(
    [
        (1, "Chicken breast", POULTRY),
        (2, "Cola", BEVERAGES),
        (3, "Mystery stew", UNLISTED),
        (4, "Plain water ice", POULTRY),
    ],
    columns=["fdc_id", "description", "food_category_id"],
).astype({"food_category_id": "Int64"})

FOOD_NUTRIENT = pd.DataFrame(
    [
        (1, ENERGY, 160.0),
        (1, ATWATER_GENERAL, 170.0),
        (1, PROTEIN, 31.0),
        (1, VITAMIN_C, 2.0),
        (2, ENERGY, 40.0),
        (3, ATWATER_SPECIFIC, 220.0),
        (3, FAT, 9.0),
        (4, PROTEIN, 1.0),
    ],
    columns=["fdc_id", "nutrient_id", "amount"],
)

FOOD_CATEGORY = pd.DataFrame(
    [(POULTRY, "Poultry Products"), (BEVERAGES, "Beverages")], columns=["id", "description"]
)


@pytest.fixture
def features() -> pd.DataFrame:
    return preprocess.build_features(FOOD, FOOD_NUTRIENT, FOOD_CATEGORY).set_index("description")


def test_drops_excluded_categories_and_foods_without_calories(features):
    assert sorted(features.index) == ["Chicken breast", "Mystery stew"]


def test_averages_energy_and_atwater_values_into_one_calorie_column(features):
    assert features.loc["Chicken breast", "calories"] == 165.0
    assert features.loc["Mystery stew", "calories"] == 220.0


def test_keeps_target_nutrients_fills_missing_ones_with_zero_and_ignores_others(features):
    chicken = features.loc["Chicken breast"]
    assert chicken["protein_g"] == 31.0
    assert chicken[["carbs_g", "fat_g", "fiber_g", "sodium_mg"]].tolist() == [0, 0, 0, 0]
    assert features.loc["Mystery stew", "fat_g"] == 9.0
    assert not any("1162" in str(col) for col in features.columns)


def test_one_hot_encodes_categories_by_name_with_a_fallback_for_unlisted_ids(features):
    cat_cols = sorted(c for c in features.columns if c.startswith("cat_"))
    assert cat_cols == ["cat_Poultry Products", "cat_category_99"]
    assert bool(features.loc["Chicken breast", "cat_Poultry Products"])
    assert bool(features.loc["Mystery stew", "cat_category_99"])
    assert "food_category_id" not in features.columns


def test_main_reads_the_csvs_and_writes_pickle_and_csv(tmp_path):
    data_dir, out_dir = tmp_path / "data", tmp_path / "out"
    data_dir.mkdir()
    FOOD.to_csv(data_dir / "food.csv", index=False)
    FOOD_NUTRIENT.to_csv(data_dir / "food_nutrient.csv", index=False)
    FOOD_CATEGORY.to_csv(data_dir / "food_category.csv", index=False)

    preprocess.main(data_dir, out_dir)

    saved = pd.read_pickle(out_dir / "food_features.pkl")
    assert sorted(saved["description"]) == ["Chicken breast", "Mystery stew"]
    assert len(pd.read_csv(out_dir / "food_features.csv")) == 2
