"""Tests for Pydantic recipe schemas."""

import pytest

from ai.schemas import Ingredient, Recipe, Step


def test_ingredient_stated():
    ing = Ingredient(name="Ghee", quantity="1 teaspoon", measurement_status="stated")
    assert ing.measurement_status == "stated"


def test_ingredient_unknown_null_quantity():
    ing = Ingredient(name="Salt", quantity=None, measurement_status="unknown")
    assert ing.quantity is None
    assert ing.measurement_status == "unknown"


def test_ingredient_invalid_status_rejected():
    with pytest.raises(Exception):
        Ingredient(name="X", quantity="1", measurement_status="guessed")


def test_recipe_steps_must_be_ordered():
    with pytest.raises(Exception):
        Recipe(
            job_id="j1",
            title="T",
            steps=[
                Step(step=2, instruction="B", start_seconds=0.0, end_seconds=1.0),
                Step(step=1, instruction="A", start_seconds=1.0, end_seconds=2.0),
            ],
        )


def test_recipe_end_before_start_rejected():
    with pytest.raises(Exception):
        Recipe(
            job_id="j1",
            title="T",
            steps=[
                Step(step=1, instruction="A", start_seconds=10.0, end_seconds=5.0)
            ],
        )


def test_recipe_valid_full():
    recipe = Recipe(
        job_id="abc123",
        title="Dadi's Gajar Ka Halwa",
        ingredients=[
            Ingredient(name="Ghee", quantity="1 teaspoon", measurement_status="estimated")
        ],
        steps=[
            Step(
                step=1,
                instruction="Add ghee to pan.",
                visual_cue="Ghee melts.",
                start_seconds=42.5,
                end_seconds=46.8,
                needs_confirmation=True,
            )
        ],
    )
    assert recipe.title == "Dadi's Gajar Ka Halwa"
    assert recipe.ingredients[0].measurement_status == "estimated"
