"""Operator-only transcription probe. Never print request data or exception bodies."""
import argparse
import json
import os
import time
import uuid
from pathlib import Path

import boto3
import requests

from backend.transcription.media import inspect_video


def validate(document, job_id, seconds):
    if document["jobName"] != "andaaz-" + job_id or document["status"] != "COMPLETED":
        raise ValueError("Wrong transcript")
    result = document["results"]
    words = [x for x in result["items"] if x["type"] == "pronunciation"]
    for rows in (words, result.get("segments", [])):
        previous = 0
        for row in rows:
            start, end = float(row["start_time"]), float(row["end_time"])
            if not previous <= start <= end <= seconds + 0.05:
                raise ValueError("Invalid timestamps")
            previous = start
    if bool(result["transcripts"][0]["transcript"]) != bool(words):
        raise ValueError("Inconsistent transcript")
    return len(words)


def wait(states, arn):
    deadline = time.monotonic() + 4200
    while time.monotonic() < deadline:
        try:
            execution = states.describe_execution(executionArn=arn)
        except states.exceptions.ExecutionDoesNotExist:
            pass
        else:
            if execution["status"] != "RUNNING":
                print("execution:", execution["status"])
                if execution["status"] != "SUCCEEDED":
                    raise RuntimeError("Workflow failed")
                return execution
        time.sleep(10)
    raise TimeoutError


def run():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", type=Path)
    parser.add_argument("--source", choices=["upload", "recording"], default="upload")
    parser.add_argument("--live", action="store_true", help="Consume one guest reservation")
    args = parser.parse_args()
    path = args.path
    size = path.stat().st_size
    content = {".mp4": "video/mp4", ".webm": "video/webm"}[path.suffix.lower()]
    if not 0 < size <= 300000000:
        raise ValueError("Invalid size")
    seconds = inspect_video(str(path), 600 if args.source == "upload" else 1200, lambda: None)
    print(json.dumps({"seconds": seconds, "bytes": size, "source": args.source}))
    if not args.live:
        return
    session = boto3.Session(region_name="ap-south-1")
    stack = session.client("cloudformation").describe_stacks(StackName="sam-app")["Stacks"][0]
    outputs = {o["OutputKey"]: o["OutputValue"] for o in stack["Outputs"]}
    api = outputs["ApiUrl"]
    states = session.client("stepfunctions")
    reservation = requests.post(api + "/upload", json={
        "filename": path.name, "duration_seconds": seconds, "content_type": content,
        "size_bytes": size, "source": args.source,
        "browser_id": os.environ["BROWSER_ID"], "idempotency_key": str(uuid.uuid4()),
    }, timeout=30, allow_redirects=False)
    reservation.raise_for_status()
    data = reservation.json()
    job_id = data["job_id"]
    print("job:", job_id)
    with path.open("rb") as body:
        put = requests.put(data["upload_url"], data=body, headers={
            "Content-Type": content, "Content-Length": str(size), "If-None-Match": "*",
        }, timeout=900, allow_redirects=False)
    put.raise_for_status()
    arn = outputs["WorkflowArn"].replace(":stateMachine:", ":execution:") + ":" + job_id
    execution = wait(states, arn)
    status = requests.get(api + "/status/" + job_id, headers={
        "Authorization": "Bearer " + data["job_token"]
    }, timeout=30, allow_redirects=False)
    status.raise_for_status()
    if status.json()["status"] not in ("processing", "completed"):
        raise RuntimeError("Unexpected job state")
    s3 = session.client("s3")
    with s3.get_object(Bucket=outputs["BucketName"], Key=f"transcripts/{job_id}.json")["Body"] as stream:
        words = validate(json.load(stream), job_id, seconds)
    elapsed = (execution["stopDate"] - execution["startDate"]).total_seconds()
    print(json.dumps({"workflow_seconds": elapsed, "words": words,
                      "real_time_factor": elapsed / seconds}))


if __name__ == "__main__":
    started = time.monotonic()
    try:
        run()
    except Exception as exc:  # noqa: BLE001 - probe must not print response bodies
        response = getattr(exc, "response", None)
        print("Failed:", type(exc).__name__, getattr(response, "status_code", ""), 
              "elapsed seconds:", round(time.monotonic() - started, 2))
        raise SystemExit(1) from None
