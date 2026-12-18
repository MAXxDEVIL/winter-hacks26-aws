import secrets

import pytest
from moto import mock_aws

from backend.api import jobs


@pytest.fixture
def db(monkeypatch):
    for key, value in {
        "AWS_DEFAULT_REGION": "ap-south-1", "JOB_TABLE": "guest-jobs",
        "VIDEO_BUCKET": "test-videos", "GUEST_KEY": secrets.token_hex(32),
        "MAX_VIDEO_BYTES": 300000000, "MAX_VIDEO_SECONDS": 150,
        "UPLOAD_VIDEO_SECONDS": 600, "RECORDING_SECONDS": 1200,
        "IP_DAILY_LIMIT": 3, "BROWSER_DAILY_LIMIT": 3, "GLOBAL_DAILY_LIMIT": 50,
        "JOB_DAYS": 7, "UPLOAD_SECONDS": 900, "CLAIM_SECONDS": 960, "PLAYBACK_SECONDS": 300,
    }.items():
        monkeypatch.setenv(key, str(value))
    monkeypatch.setattr(jobs, "now", lambda: 1800000000)
    with mock_aws():
        table = jobs.table()
        table.meta.client.create_table(
            TableName=table.name,
            KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"}],
            AttributeDefinitions=[{"AttributeName": "pk", "AttributeType": "S"}],
            BillingMode="PAY_PER_REQUEST",
        )
        monkeypatch.setattr(jobs, "table", lambda: table)
        yield table
