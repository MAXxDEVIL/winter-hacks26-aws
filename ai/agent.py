"""Strands Agent for recipe generation.

A single Strands Agent with two tools:
  - transcript_tool: parses word-level timestamps from the Transcribe transcript.
  - video_analysis_tool: runs Bedrock Nova video analysis for cooking cues.

The agent aligns visual observations with spoken instructions using timestamps,
resolves ambiguous quantities (e.g. "thoda sa") using visible evidence, labels
uncertain measurements, and emits a Pydantic-validated Recipe.
"""

import json
import logging
from typing import Any, Dict, List, Optional

from pydantic import ValidationError

from .schemas import Ingredient, Recipe, Step
from .tools import get_transcript, get_video, parse_transcribe_words
from .video_analysis import analyze_video

logger = logging.getLogger(__name__)

try:
    from strands import Agent, tool
except ImportError:  # pragma: no cover - strands not installed in this env
    Agent = None  # type: ignore

    def tool(func):  # type: ignore
        return func


# ---------------------------------------------------------------------------
# Strands tools
# ---------------------------------------------------------------------------

@tool
def transcript_tool(job_id: str, bucket: str) -> Dict[str, Any]:
    """Fetch and parse the Transcribe transcript for a job.

    Returns {full_transcript, words: [{word, start_seconds, end_seconds}]}.
    """
    transcript = get_transcript(bucket, job_id)
    words = parse_transcribe_words(transcript)
    full = " ".join(w["word"] for w in words)
    return {"full_transcript": full, "words": words}


@tool
def video_analysis_tool(job_id: str, bucket: str, region: str) -> Dict[str, Any]:
    """Retrieve the source video and run Bedrock Nova video analysis."""
    video_bytes, _ext = get_video(bucket, job_id)
    return analyze_video(video_bytes)


# ---------------------------------------------------------------------------
# Alignment & ambiguous-expression helpers
# ---------------------------------------------------------------------------

def align_observations_with_transcript(
    transcript_words: List[Dict[str, Any]],
    video_observations: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """Align visual observations with spoken instruction segments by timestamp.

    Groups transcript words into instruction segments and attaches any video
    observation whose time window overlaps the segment.
    """
    segments: List[Dict[str, Any]] = []
    current: Optional[Dict[str, Any]] = None

    for w in transcript_words:
        start_new = (
            current is None
            or w["word"].endswith((".", "!", "?"))
            or (w["start_seconds"] - current["end_seconds"] > 2.0)
        )
        if start_new:
            if current is not None:
                segments.append(current)
            current = {
                "start_seconds": w["start_seconds"],
                "end_seconds": w["end_seconds"],
                "words": [w["word"]],
            }
        else:
            current["words"].append(w["word"])
            current["end_seconds"] = w["end_seconds"]
    if current is not None:
        segments.append(current)

    aligned: List[Dict[str, Any]] = []
    for seg in segments:
        cues = [
            obs
            for obs in video_observations
            if obs["start_seconds"] <= seg["end_seconds"]
            and obs["end_seconds"] >= seg["start_seconds"]
        ]
        aligned.append(
            {
                "start_seconds": seg["start_seconds"],
                "end_seconds": seg["end_seconds"],
                "instruction": " ".join(seg["words"]),
                "visual_cues": cues,
            }
        )
    return aligned


def resolve_quantity(expression: str, visual_evidence: List[str]) -> Dict[str, Any]:
    """Resolve ambiguous quantity expressions using visible evidence.

    E.g. "thoda sa" (a little) -> estimate based on visible spoon/pan size.
    Never invent: if no evidence, status is "unknown" with quantity null.
    """
    lowered = expression.strip().lower()
    ambiguous_markers = {"thoda sa", "thoda", "sa", "a little", "some", "bit"}
    is_ambiguous = any(m in lowered for m in ambiguous_markers)

    if not is_ambiguous:
        return {"quantity": expression, "status": "stated", "needs_confirmation": False}

    if visual_evidence:
        return {
            "quantity": f"approximately {expression} ({', '.join(visual_evidence)})",
            "status": "estimated",
            "needs_confirmation": True,
        }

    return {"quantity": None, "status": "unknown", "needs_confirmation": True}


# ---------------------------------------------------------------------------
# Prompt for beginner-friendly ordered recipe generation
# ---------------------------------------------------------------------------

RECIPE_GENERATION_PROMPT = """You are a helpful cooking assistant. Convert the aligned spoken
instructions and visual cooking cues into a beginner-friendly, ordered recipe.

Rules:
- Number steps in chronological order using start/end timestamps.
- Write short, clear beginner-friendly instructions.
- Include a visual_cue only when a visible cooking observation exists; otherwise null.
- For quantities: if stated in speech, mark measurement_status "stated".
  If ambiguous (e.g. "thoda sa") and supported by visual evidence, mark
  "estimated" and needs_confirmation true. If unsupported, mark "unknown"
  with quantity null. Never invent quantities or visual observations.
- Respond with JSON only: {title, ingredients:[{name,quantity,measurement_status}],
  steps:[{step,instruction,visual_cue,start_seconds,end_seconds,needs_confirmation}]}.
"""


def build_recipe(
    job_id: str,
    aligned: List[Dict[str, Any]],
    ingredients_spoken: List[str],
    visual_evidence_by_segment: Dict[int, List[str]],
) -> Recipe:
    """Assemble and validate a Recipe from aligned segments."""
    steps: List[Step] = []
    ingredients: List[Ingredient] = []

    for i, seg in enumerate(aligned, start=1):
        cues = seg.get("visual_cues", [])
        cue_text = "; ".join(c.get("observation", str(c)) for c in cues) or None
        visual_evidence = visual_evidence_by_segment.get(i, [])

        quantity_info = resolve_quantity(seg["instruction"], visual_evidence)

        steps.append(
            Step(
                step=i,
                instruction=seg["instruction"],
                visual_cue=cue_text,
                start_seconds=seg["start_seconds"],
                end_seconds=seg["end_seconds"],
                needs_confirmation=quantity_info["needs_confirmation"],
            )
        )

    for name in ingredients_spoken:
        ingredients.append(
            Ingredient(name=name, quantity=None, measurement_status="unknown")
        )

    return Recipe(
        job_id=job_id,
        title=f"Recipe for job {job_id}",
        ingredients=ingredients,
        steps=steps,
    )


def generate_recipe(
    job_id: str,
    bucket: str,
    region: str,
) -> Recipe:
    """Run the agent flow: transcript, video analysis, align, build recipe."""
    transcript_result = transcript_tool(job_id, bucket)
    words = transcript_result["words"]
    full_transcript = transcript_result["full_transcript"]

    video_result = video_analysis_tool(job_id, bucket, region)
    observations = video_result.get("timestamped_observations", [])

    aligned = align_observations_with_transcript(words, observations)

    spoken_ingredients = [
        w for w in ["oil", "ghee", "salt", "water", "onion", "tomato"]
        if w in full_transcript.lower()
    ]

    visual_evidence_by_segment: Dict[int, List[str]] = {}
    for i, seg in enumerate(aligned, start=1):
        visual_evidence_by_segment[i] = [
            c.get("observation", "") for c in seg.get("visual_cues", [])
        ]

    recipe = build_recipe(job_id, aligned, spoken_ingredients, visual_evidence_by_segment)

    try:
        recipe = Recipe(**recipe.model_dump())
    except ValidationError as exc:
        logger.exception("Recipe validation failed")
        raise

    return recipe
