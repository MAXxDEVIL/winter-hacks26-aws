"""Bedrock Nova video analysis for cooking cues.

Extracts actions, gestures, utensils, ingredients, and visual cooking cues
from a cooking video using Amazon Bedrock Nova (video input capable model).
"""

import json
import logging
import os
from typing import Any, Dict, List, Optional

import boto3

logger = logging.getLogger(__name__)


def _bedrock_client():
    return boto3.client("bedrock-runtime", region_name=os.environ.get("AWS_REGION"))


# Candidate Nova models supporting video input. Developer 2 verifies model access
# in the selected region; the first listed is used by default.
NOVA_VIDEO_MODELS = [
    "amazon.nova-pro-v1:0",
    "amazon.nova-lite-v1:0",
]


def resolve_model_id(model_id: Optional[str] = None) -> str:
    """Pick a Nova video model id. Developer 2 confirms region/model access."""
    return model_id or NOVA_VIDEO_MODELS[0]


def analyze_video(
    video_bytes: bytes,
    model_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Run Bedrock Nova video analysis.

    Returns a dict with:
      video_actions, gestures, utensils, ingredients_observed, cooking_cues,
      timestamped_observations: [{start_seconds, end_seconds, observation}]
    """
    model_id = resolve_model_id(model_id)

    prompt = (
        "You are analyzing a cooking video. "
        "Identify cooking actions, hand gestures, utensils, ingredients, and "
        "visual cooking cues. For each observation provide a start and end "
        "timestamp in seconds. "
        "Respond with JSON only, keys: "
        "video_actions, gestures, utensils, ingredients_observed, "
        "cooking_cues, timestamped_observations."
    )

    try:
        response = _bedrock_client().invoke_model(
            modelId=model_id,
            body=json.dumps(
                {
                    "input": {
                        "video": video_bytes,
                        "prompt": prompt,
                    }
                }
            ),
            contentType="application/json",
            accept="application/json",
        )
        response_body = json.loads(response["body"].read())
    except Exception as exc:  # pragma: no cover - depends on live AWS
        logger.exception("Bedrock video analysis failed")
        raise RuntimeError(f"Bedrock video analysis failed: {exc}") from exc

    observations = response_body.get("timestamped_observations", [])
    return {
        "video_actions": response_body.get("video_actions", []),
        "gestures": response_body.get("gestures", []),
        "utensils": response_body.get("utensils", []),
        "ingredients_observed": response_body.get("ingredients_observed", []),
        "cooking_cues": response_body.get("cooking_cues", []),
        "timestamped_observations": observations,
    }
