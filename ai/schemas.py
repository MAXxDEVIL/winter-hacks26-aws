"""Pydantic schemas for the structured recipe output.

Matches the Shared Integration Contract recipe schema in README.md.
Pydantic V2 style.
"""

from typing import List, Optional

from pydantic import BaseModel, Field, field_validator


class Ingredient(BaseModel):
    name: str = Field(..., description="Ingredient name")
    quantity: Optional[str] = Field(
        None, description="Quantity as stated or estimated; null when unknown"
    )
    measurement_status: str = Field(
        ..., description="One of: stated, estimated, unknown"
    )

    @field_validator("measurement_status")
    @classmethod
    def _validate_measurement_status(cls, v: str) -> str:
        allowed = {"stated", "estimated", "unknown"}
        if v not in allowed:
            raise ValueError(f"measurement_status must be one of {allowed}")
        return v


class Step(BaseModel):
    step: int = Field(..., description="1-based step number")
    instruction: str = Field(..., description="Beginner-friendly instruction")
    visual_cue: Optional[str] = Field(
        None, description="Visible cooking cue, null if none observed"
    )
    start_seconds: float = Field(..., description="Segment start timestamp")
    end_seconds: float = Field(..., description="Segment end timestamp")
    needs_confirmation: bool = Field(
        False, description="True when a measurement or cue is uncertain"
    )

    @field_validator("end_seconds")
    @classmethod
    def _end_after_start(cls, v: float, info) -> float:
        if info.data is not None and "start_seconds" in info.data:
            if v < info.data["start_seconds"]:
                raise ValueError("end_seconds must be >= start_seconds")
        return v


class Recipe(BaseModel):
    job_id: str = Field(..., description="Processing job id")
    title: str = Field(..., description="Recipe title")
    ingredients: List[Ingredient] = Field(
        default_factory=list, description="List of ingredients"
    )
    steps: List[Step] = Field(
        default_factory=list, description="Ordered cooking steps"
    )

    @field_validator("steps")
    @classmethod
    def _steps_ordered(cls, v: List[Step]) -> List[Step]:
        for i, step in enumerate(v, start=1):
            if step.step != i:
                raise ValueError("steps must be numbered 1..N in order")
        return v


class AnalysisResult(BaseModel):
    job_id: str
    video_actions: List[str] = Field(default_factory=list)
    gestures: List[str] = Field(default_factory=list)
    utensils: List[str] = Field(default_factory=list)
    ingredients_observed: List[str] = Field(default_factory=list)
    cooking_cues: List[str] = Field(default_factory=list)
    timestamped_observations: List[dict] = Field(default_factory=list)
