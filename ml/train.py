"""
Train a NearestNeighbors recommender on the preprocessed food feature matrix.

Inputs:  ml/food_features.pkl
Outputs: ml/recommender.pkl  — fitted NearestNeighbors model
         ml/scaler.pkl       — fitted StandardScaler
         ml/food_index.pkl   — DataFrame with fdc_id, name, category, raw nutritional values
"""

import pathlib
import pickle
import pandas as pd
from sklearn.neighbors import NearestNeighbors
from sklearn.preprocessing import StandardScaler

# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------
ML_DIR = pathlib.Path(__file__).resolve().parent

NUTRIENT_COLS = ["calories", "protein_g", "carbs_g", "fat_g", "fiber_g", "sodium_mg"]
N_NEIGHBORS = 20


def category_columns(df: pd.DataFrame) -> list[str]:
    return [c for c in df.columns if c.startswith("cat_")]


def build_food_index(df: pd.DataFrame) -> pd.DataFrame:
    """Metadata + raw nutritional values, with the category name recovered from the one-hot columns."""
    cat_matrix = df[category_columns(df)].astype(int)
    # idxmax gives the first column holding the max; rows with no category become "Unknown"
    cat_labels = cat_matrix.idxmax(axis=1).where(cat_matrix.max(axis=1) == 1, other="Unknown")
    cat_labels = cat_labels.str.removeprefix("cat_")

    return pd.DataFrame({
        "fdc_id":    df["fdc_id"].values,
        "name":      df["description"].values,
        "category":  cat_labels.values,
        "calories":  df["calories"].values,
        "protein_g": df["protein_g"].values,
        "carbs_g":   df["carbs_g"].values,
        "fat_g":     df["fat_g"].values,
        "fiber_g":   df["fiber_g"].values,
        "sodium_mg": df["sodium_mg"].values,
    })


def fit_model(df: pd.DataFrame) -> tuple[NearestNeighbors, StandardScaler]:
    """Scale nutrients + categories, then fit a cosine NearestNeighbors model on them."""
    X = df[NUTRIENT_COLS + category_columns(df)].astype(float).values

    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(X)

    print(f"Fitting NearestNeighbors (n_neighbors={N_NEIGHBORS}, metric='cosine')...")
    model = NearestNeighbors(n_neighbors=N_NEIGHBORS, metric="cosine", algorithm="brute")
    model.fit(X_scaled)
    return model, scaler


def save_pkl(obj, path: pathlib.Path, label: str) -> None:
    with open(path, "wb") as f:
        pickle.dump(obj, f)
    print(f"  Saved {label}: {path}")


def main(ml_dir: pathlib.Path = ML_DIR) -> None:
    print("Loading food_features.pkl...")
    df = pd.read_pickle(ml_dir / "food_features.pkl")
    print(f"  {len(df):,} foods, {len(df.columns)} columns")

    food_index = build_food_index(df)
    model, scaler = fit_model(df)

    save_pkl(model,      ml_dir / "recommender.pkl", "recommender")
    save_pkl(scaler,     ml_dir / "scaler.pkl",      "scaler")
    save_pkl(food_index, ml_dir / "food_index.pkl",  "food_index")

    print(f"\nDone. food_index shape: {food_index.shape}")
    print(food_index.head(3).to_string())


if __name__ == "__main__":
    main()
