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
        S3[(Private Amazon S3 bucket)]
        L2[Lambda: Start transcription]
        TR[Amazon Transcribe]
        EB[Amazon EventBridge]
        CW[Amazon CloudWatch]
        API --> L1
        L1 -->|Presigned URLs, status, recipes| S3
        S3 -->|Object created: uploads/ only| L2
        L2 -->|Start batch job| TR
        TR -->|Write timestamped transcript| S3
        TR -->|Job completed or failed| EB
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
    EB -->|Completed job| L3
    EB -->|Failed job: update status| L2
    S3 -->|Video and timestamped transcript| L3
    L3 -->|Save recipe and status JSON| S3
    L3 -.-> CW
```

The frontend uploads videos directly to S3. Amazon Transcribe generates timestamped speech data, then EventBridge triggers the recipe-generation Lambda. Strands Agents and Amazon Bedrock combine speech with visual observations to produce a structured recipe. The frontend polls the API for completion.

No separately configured CloudFront distribution, EC2 instance, database, or custom model training is required. Amplify Hosting uses managed CDN infrastructure; if account restrictions prevent deployment, serve the small demo frontend through API Gateway and Lambda instead.

## Technology Stack

| Domain | Technologies |
| --- | --- |
| Frontend | React, Vite, TypeScript, Tailwind CSS, Amplify Hosting |
| Backend | Python, Boto3, Lambda, API Gateway, S3 |
| Event processing | Amazon Transcribe, EventBridge |
| AI | Strands Agents SDK, Amazon Bedrock (Nova), Pydantic |
| Infrastructure | AWS SAM, IAM, CloudWatch |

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

- [ ] Select an AWS region with the required Transcribe and Bedrock model availability; verify model access with Developer 3.
- [x] Create AWS SAM infrastructure template.
- [ ] Configure a private S3 bucket, CORS, lifecycle rules, and least-privilege IAM permissions.
- [x] Implement API Gateway routes and API-handler Lambda.
- [x] Generate unique job IDs and short-lived presigned upload URLs.
- [ ] Validate upload metadata and enforce demo limits (2–5 minute videos, agreed file size).
- [x] Implement S3-based job status and recipe retrieval, including presigned playback URLs.
- [ ] Configure S3 object-created notifications filtered to `uploads/`.
- [ ] Implement transcription Lambda and start Amazon Transcribe batch jobs.
- [ ] Configure transcription language settings and write timestamped output to S3.
- [ ] Configure EventBridge rules for completed and failed transcription jobs.
- [ ] Deploy the AI Lambda supplied by Developer 3 and configure permissions, memory, and timeout.
- [ ] Handle failed jobs, duplicate events, retries, and status updates.
- [ ] Configure CloudWatch logs and appropriate access restrictions for demo APIs.
- [ ] Deploy infrastructure and share API base URL with Developer 1.
- [ ] Test the complete pipeline with a mock AI generator before integration.

**Deliverable:** A deployed serverless backend that handles uploads, transcription, orchestration, status tracking, and recipe retrieval.

## Developer 3 — AI & Multimodal Processing

**Owner:** TBD  
**Directories:** `ai/`

- [ ] Set up Strands Agents SDK, Boto3, and Pydantic dependencies.
- [ ] Verify access to a Bedrock Nova model supporting video input in the selected region.
- [ ] Implement parsing of Amazon Transcribe word-level timestamps.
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

## Shared Integration Contract

Agree on these interfaces before starting independent development. The following are proposed MVP contracts, not existing deployed APIs.

### API endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | `/upload` | Create job and return presigned upload URL |
| GET | `/status/{job_id}` | Retrieve current processing stage |
| GET | `/recipe/{job_id}` | Retrieve completed recipe and playback URL |

Example upload response:

```json
{
  "job_id": "abc123",
  "upload_url": "<presigned-s3-url>",
  "content_type": "video/mp4"
}
```

Example status response:

```json
{
  "job_id": "abc123",
  "status": "processing",
  "stage": "video_analysis"
}
```

Status values: `pending`, `processing`, `completed`, `failed`. Processing stages: `upload`, `transcription`, `video_analysis`, `recipe_generation`. Failed jobs should include a safe error message.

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

## Shared Milestones

- [ ] Assign developer names and finalize API and recipe schema contracts.
- [ ] Developer 1 completes mock frontend workflow.
- [ ] Developer 2 completes upload and transcription workflow with a mock recipe generator.
- [ ] Developer 3 completes standalone AI testing using sample videos and transcripts.
- [ ] Integrate the AI Lambda with EventBridge and S3.
- [ ] Connect frontend to deployed API.
- [ ] Test end-to-end with a real cooking video.
- [ ] Test failed uploads, transcription failures, uncertain measurements, and duplicate events.
- [ ] Verify private storage, access controls, and AWS cost limits.
- [ ] Record demo video and document deployment instructions.

## MVP Scope

Use one Strands Agent, three Lambda functions, one private S3 bucket, and asynchronous event-driven processing. Avoid additional databases, custom computer vision training, multi-agent orchestration, and user accounts for the controlled demo. Restrict access to the demo and obtain permission from recorded participants; public production deployment requires additional authentication, privacy, and abuse protections.