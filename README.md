# winter-hacks26-aws (Andaaz Se)

An AWS-powered application that transforms traditional cooking videos into beginner-friendly recipes by combining spoken instructions, gestures, ingredient measurements, and visual cooking cues.

## System Architecture

```mermaid
flowchart TD
    subgraph FE[Developer 1 - Frontend]
        UI[React + Vite application]
        HOST[AWS Amplify Hosting]
        HOST --> UI
    end

    subgraph BE[Developer 2 - Backend and Cloud]
        API[Amazon API Gateway]
        L1[Lambda: API handler]
        DDB[(DynamoDB guest/job table)]
        S3[(Private Amazon S3 bucket)]
        L2[Lambda: Faster Whisper transcription worker]
        EB[Amazon EventBridge]
        CW[Amazon CloudWatch]
        API --> L1
        L1 -->|Atomic quota + job state| DDB
        L1 -->|Presigned upload/read URLs, status, recipes| S3
        S3 -->|Object created: uploads/| L2
        L2 -->|Claim/complete job| DDB
        L2 -->|Write transcript JSON| S3
        L2 -->|Completed or failed status| S3
        L1 -.-> CW
        L2 -.-> CW
    end

    subgraph AI[Developer 3 - AI and Multimodal Processing]
        L3[Lambda: Generate recipe]
        AG[Strands Agent]
        BR[Amazon Bedrock - Nova]
        L3 --> AG
        AG -->|Video analysis and recipe reasoning| BR
        BR -->|Visual observations and model response| AG
        AG -->|Validated recipe| L3
    end

    UI -->|Request upload URL, poll status, fetch recipe| API
    UI -->|Direct presigned video upload| S3
    EB -->|Completed transcription (Phase 6)| L3
    S3 -->|Video and timestamped transcript| L3
    L3 -->|Save recipe and status JSON| S3
    L3 -.-> CW
```

Guest flow: browser generates UUID v4 and sends `POST /upload` with upload metadata. API validates request, reads source IP from API Gateway request context, hashes IP with a Secrets Manager key, reserves quota atomically in DynamoDB (3/IP/day, 3/browser/day, 50/global/day IST, 1 active browser job), writes pending status to S3, and returns a per-job bearer token plus presigned S3 PUT URL. Browser uploads directly to S3 with signed `Content-Type`, `Content-Length`, and `If-None-Match: *`. S3 `ObjectCreated:Put` triggers the container worker. Worker claims the exact authorized object in DynamoDB, validates size/type/duration/audio, runs Faster Whisper (`small`, multilingual, CPU, `int8`, word timestamps), writes `transcripts/{job_id}.json`, and marks job completed/failed. Frontend polls status/recipe with `Authorization: Bearer <job_token>`.

No separately configured CloudFront distribution, EC2 instance, database, or custom model training is required. Amplify Hosting uses managed CDN infrastructure; if account restrictions prevent deployment, serve the small demo frontend through API Gateway and Lambda instead.

## Technology Stack

| Domain | Technologies |
| --- | --- |
| Frontend | React, Vite, TypeScript, Tailwind CSS, Amplify Hosting |
| Backend | Python, Boto3, Lambda, API Gateway, S3, Faster Whisper |
| Event processing | S3 notifications, EventBridge (Phase 6) |
| AI | Strands Agents SDK, Amazon Bedrock (Nova), Pydantic |
| Infrastructure | AWS SAM, IAM, CloudWatch, ECR (container image) |

## Developer 1 — Frontend & UI/UX

**Owner:** TBD  
**Directories:** `frontend/`

- [ ] Initialize React + Vite + TypeScript project and styling.
- [ ] Design video upload, processing, and recipe result screens.
- [ ] Implement browser camera recording or video file upload; ensure a supported media format such as MP4 is accepted.
- [ ] Request a presigned S3 upload URL from the backend.
- [ ] Upload video directly to S3 with upload progress and error handling.
- [ ] Poll the job status API and display processing stages.
- [ ] Fetch and render the generated recipe, ingredients, instructions, and visual cooking cues.
- [ ] Implement clickable timestamps that seek to the relevant video segment.
- [ ] Allow local editing of uncertain ingredient measurements.
- [ ] Implement responsive layouts and loading, failure, and retry states.
- [ ] Test against mock API responses and integrate the real backend.
- [ ] Deploy the frontend and verify the full user flow.

**Deliverable:** A responsive web application that accepts a cooking video and displays an editable, timestamp-linked recipe.

## Developer 2 — Backend & AWS Cloud Infrastructure

**Owner:** TBD  
**Directories:** `backend/`, `infrastructure/`

- [ ] Select an AWS region with required Bedrock, Lambda, and ECR support; verify Bedrock access with Developer 3.
- [x] Create AWS SAM infrastructure template.
- [ ] Configure a private S3 bucket, CORS, lifecycle rules, and least-privilege IAM permissions.
- [x] Implement API Gateway routes and API-handler Lambda.
- [x] Generate unique job IDs and short-lived presigned upload URLs.
- [ ] Validate upload metadata and enforce demo limits (2–5 minute videos, agreed file size).
- [x] Implement S3-based job status and recipe retrieval, including presigned playback URLs.
- [x] Configure S3 object-created notifications filtered to `uploads/`.
- [x] Implement containerized Faster Whisper transcription Lambda (S3 trigger, local model, word timestamps).
- [x] Configure transcription settings (`small`, multilingual, `hi` default, CPU/int8, VAD, word timestamps) and write Transcribe-compatible transcript JSON to S3.
- [x] Add a local real-Hindi-MP4 integration test, skipped unless `HINDI_MP4` is set.
- [ ] Configure EventBridge rules for completed and failed transcription jobs.
- [ ] Deploy the AI Lambda supplied by Developer 3 and configure permissions, memory, and timeout.
- [ ] Handle failed jobs, duplicate events, retries, and status updates.
- [ ] Configure CloudWatch logs and appropriate access restrictions for demo APIs.
- [ ] Build/push the Lambda container image to ECR and safely replace the ZIP-based transcription Lambda.
- [ ] Deploy infrastructure and share API base URL with Developer 1.
- [ ] Test the complete upload-to-transcription pipeline with a mock recipe generator before integration.

**Deliverable:** A deployed serverless backend that handles uploads, transcription, orchestration, status tracking, and recipe retrieval.

## Developer 3 — AI & Multimodal Processing

**Owner:** TBD  
**Directories:** `ai/`

- [ ] Set up Strands Agents SDK, Boto3, and Pydantic dependencies.
- [ ] Verify access to a Bedrock Nova model supporting video input in the selected region.
- [ ] Implement parsing of Transcribe-compatible transcript JSON word-level timestamps (from Faster Whisper).
- [ ] Implement retrieval of the source video and transcript from S3.
- [ ] Implement Bedrock video analysis for actions, gestures, utensils, ingredients, and cooking cues.
- [ ] Align visual observations with spoken instructions using timestamps.
- [ ] Resolve expressions such as “thoda sa” using visible evidence where possible.
- [ ] Explicitly label uncertain measurements; do not invent quantities or visual observations.
- [ ] Implement a single Strands Agent with transcript and video-analysis tools.
- [ ] Design prompts for beginner-friendly, ordered recipe generation.
- [ ] Define and validate structured recipe output using Pydantic.
- [ ] Implement recipe-generation Lambda handler and save validated results to S3.
- [ ] Update status on success or failure and avoid unnecessary duplicate processing.
- [ ] Test Hindi/Hinglish commentary and gesture alignment using sample cooking videos.
- [ ] Measure processing latency and optimize model calls where practical.

**Deliverable:** An AI pipeline that generates accurate, timestamped recipes combining speech and visual cooking evidence.

## Phase 5.5 — Guest Access, Quotas, Backend Security

### Guest upload flow (frontend contract)
1. Generate `browser_id = crypto.randomUUID()` once; store in localStorage.
2. For each submit, generate a new `idempotency_key` UUID v4.
3. `POST /upload` JSON:
```json
{
  "filename": "recipe.mp4",
  "content_type": "video/mp4",
  "size_bytes": 125000000,
  "duration_seconds": 540,
  "browser_id": "uuid-v4",
  "source": "upload",
  "idempotency_key": "uuid-v4"
}
```
`source`: `upload` (existing video, max 600s product limit) or `recording` (live recording, max 1200s product limit).
4. Success `200`:
```json
{
  "job_id": "uuid",
  "job_token": "64-hex-secret",
  "upload_url": "presigned-s3-put-url",
  "content_type": "video/mp4",
  "expires_in": 900,
  "remaining_daily_uploads": 2
}
```
5. Upload file bytes directly to `upload_url` with HTTP `PUT`. Send the exact headers signed in the URL (`Content-Type`, `Content-Length`, `If-None-Match: *`). Do not send Authorization.
6. Poll `GET /status/{job_id}` and fetch `GET /recipe/{job_id}` with `Authorization: Bearer <job_token>`.

Quota/concurrency errors return `429`:
```json
{"error":"Daily quota exhausted","restriction":"ip|browser|global","retry_at":1734048000}
{"error":"Active job","restriction":"active_job","retry_at":1734000900}
```
Idempotent retry with same `idempotency_key` + same payload returns original pending job/token/URL. Different payload with same key returns `409`.

### API endpoints

| Method | Endpoint | Auth | Purpose |
| --- | --- | --- | --- |
| POST | `/upload` | none (guest quota) | Reserve quota, create job, return presigned PUT URL + job token |
| GET | `/status/{job_id}` | `Bearer <job_token>` | Job status/stage |
| GET | `/recipe/{job_id}` | `Bearer <job_token>` | Recipe + short-lived presigned playback URL |
| GET | `/health` | none | Health check |

Status values: `pending`, `processing`, `completed`, `failed`, `expired`. Processing stages: `upload`, `transcription`, `video_analysis`, `recipe_generation`. Failures/expiry return safe error text.

### DynamoDB (`GuestJobs`, on-demand, SSE, TTL enabled)
Partition key: `pk` (S). No GSIs.

| Item | pk | Purpose | TTL |
|---|---|---|---|
| Quota counter | `day#YYYY-MM-DD#ip#<hmac>` / `...#browser#<uuid>` / `...#global` | Atomic daily used_slots | next IST midnight + 1 day |
| Active lock | `lock#<browser_id>` | One active job/browser | upload/claim deadline |
| Request | `request#<hmac(idempotency_key)>` | Idempotent upload replay/conflict | job retention |
| Job | `job#<job_id>` | Job auth/state/object identity | job retention |

Job fields: `job_id,key,size_bytes,content_type,duration,source,status,stage,deadline,ttl,token_hash,object_etag,lock_pk,nonce`.
Access patterns: GetItem by pk (status/auth/request/lock), TransactWriteItems for reserve/replay-safe create, conditional Update/Delete for worker claim and terminal release. TTL is cleanup only; code checks `deadline`/`ttl` explicitly.

### Security/validation
- No shared upload bearer token, no Cognito/accounts.
- Source IP from API Gateway `requestContext.http.sourceIp` only; IPv4-mapped IPv6 normalized; stored as HMAC-SHA256 (Secrets Manager key), not raw.
- Browser UUID is abuse-control only, never job authorization.
- Job token: 256-bit random, returned once; only SHA-256 hash stored; constant-time compare.
- Quotas enforced atomically with DynamoDB conditional transactions; rejected quota does not increment others.
- Upload URL: presigned S3 PUT, signed `Content-Type`, `Content-Length`, `If-None-Match: *`; bucket policy denies upload without `If-None-Match`. Private bucket, no public access.
- Worker validates S3 object size/type/etag, magic bytes, stream shape, duration, audio presence via PyAV; rejects mismatch/corrupt/oversized media before Whisper.
- Duplicate S3 events/retries safe: conditional DynamoDB claim + terminal transition keyed by object ETag; transcript/status writes guarded.
- No secrets/tokens/auth headers logged; 500 responses generic; no-store responses.

### Limits (defaults, configurable in SAM)
- Daily quotas: 3/IP, 3/browser, 50/global (IST calendar day).
- Max upload size: 300 MB (`MaxVideoBytes`, hard-capped at 300000000).
- Product duration limits: upload 600s, recording 1200s.
- Current effective worker limit: `MaxVideoSeconds` default 150s (safe for single Lambda Whisper invocation). Requests above effective limit are rejected; raise only after Phase 5.6 parallel transcription is deployed.
- Upload reservation: 900s. Worker claim lease: 960s. Job record retention: 7 days.

Supported formats: MP4 and WebM (vp8/vp9/av1 + opus/vorbis). Source (`upload` vs `recording`) is client-declared; backend enforces declared source limit and absolute ceilings, not provenance.

### Frontend notes
- Send exact PUT headers signed by backend. On 403 from S3, request may be expired or headers mismatched.
- Do not expose job token in URLs/logs. Keep token in memory/session storage as needed for current job.
- Video compression and live recording are frontend responsibilities (720p/24fps/1.5Mbps video + 96kbps audio target for recordings).

### Recipe schema example

```json
{
  "job_id": "abc123",
  "title": "Dadi's Gajar Ka Halwa",
  "ingredients": [
    {
      "name": "Ghee",
      "quantity": "1 teaspoon",
      "measurement_status": "estimated"
    }
  ],
  "steps": [
    {
      "step": 1,
      "instruction": "Add approximately one teaspoon of ghee to the pan.",
      "visual_cue": "A small spoon of ghee is added.",
      "start_seconds": 42.5,
      "end_seconds": 46.8,
      "needs_confirmation": true
    }
  ]
}
```

This is illustrative data, not a verified recipe. Measurements may be `stated`, `estimated`, or `unknown`. An unknown quantity may be `null`. Return a short-lived `playback_url` alongside the recipe at request time rather than storing an expiring URL in the recipe JSON.

### S3 object layout

```text
uploads/{job_id}.mp4
transcripts/{job_id}.json
analysis/{job_id}.json
recipes/{job_id}.json
status/{job_id}.json
```

## Repository Structure

```text
andaaz-se/
├── frontend/                  # Developer 1
├── backend/                   # Developer 2
│   ├── api/
│   └── transcription/
│       ├── handler.py
│       ├── Dockerfile
│       └── requirements.txt
├── ai/                        # Developer 3
│   ├── handler.py
│   ├── agent.py
│   ├── tools.py
│   ├── video_analysis.py
│   ├── schemas.py
│   └── requirements.txt
├── infrastructure/            # Developer 2
│   └── template.yaml
└── README.md                  # Shared
```

### Local verification

```bash
uv run --python 3.13 python -m pytest -q --tb=short
sam validate --lint -t infrastructure/template.yaml
```

The real-model test is separate and never runs in unit tests by default.

```bash
uv pip install -r backend/transcription/requirements.txt
HINDI_MP4=/path/to/real-hindi-sample.mp4 MODEL_DIR=/opt/model \
  uv run --python 3.13 python -m pytest backend/tests/local_integration -q -s
```

Set `MODEL_DIR` to a directory containing Faster Whisper `small` weights. The container image packages those weights at `/opt/model`.

## Shared Milestones

- [ ] Assign developer names and finalize API and recipe schema contracts.
- [ ] Developer 1 completes mock frontend workflow.
- [ ] Developer 2 completes upload and Faster Whisper transcription workflow with a mock recipe generator.
- [ ] Developer 3 completes standalone AI testing using sample videos and transcripts.
- [ ] Integrate the AI Lambda with EventBridge and S3 (Phase 6).
- [ ] Connect frontend to deployed API.
- [ ] Test end-to-end with a real cooking video.
- [ ] Test failed uploads, Faster Whisper transcription failures, uncertain measurements, and duplicate events.
- [ ] Verify private storage, access controls, and AWS cost limits.
- [ ] Record demo video and document deployment instructions.

## MVP Scope

Use one Strands Agent, three Lambda functions, one private S3 bucket, and asynchronous event-driven processing. The transcription worker runs as a container-image Lambda with packaged Faster Whisper model weights (no external transcription API). Avoid additional databases, custom computer vision training, multi-agent orchestration, and user accounts for the controlled demo. Restrict access to the demo and obtain permission from recorded participants; public production deployment requires additional authentication, privacy, and abuse protections.