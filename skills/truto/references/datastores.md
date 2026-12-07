# Datastores

Datastores are external storage destinations for sync job output. Supported types: Amazon S3, Google Cloud Storage, Azure Blob Storage, Postgres, BigQuery, Snowflake and Pinecone. The MongoDB Data API type (`mongo_data_api`) was removed because MongoDB ended the Atlas Data API: a stored one still lists and reads, but can't be created, edited or tested. A `qdrant` datastore answers `400` "qdrant datastores are not available on this deployment" on create, test, and an update that keeps the type.

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/datastore` | List datastores |
| `GET` | `/datastore/:id` | Get a datastore |
| `POST` | `/datastore` | Create a datastore |
| `PATCH` | `/datastore/:id` | Update a datastore |
| `DELETE` | `/datastore/:id` | Delete a datastore |
| `POST` | `/datastore/:id/test/:method` | Test a datastore operation |

## Create a Datastore

```bash
# Amazon S3 datastore
curl -X POST https://api.truto.one/datastore \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "type": "s3",
    "label": "Sync exports",
    "config": {
      "access_key_id": "AKIA...",
      "secret_access_key": "...",
      "region": "us-east-1",
      "bucket": "truto-sync"
    }
  }'
```

### Create Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `type` | string | Yes | `s3`, `google_cloud_storage`, `azure_blob_storage`, `postgres`, `bigquery`, `snowflake` or `pinecone` |
| `label` | string | Yes | Display name |
| `environment_id` | uuid | Auto | Auto-set from API token |
| `config` | object | Yes | Type-specific configuration |

### Config by Type

**Google Cloud Storage:**

| Field | Type | Description |
|-------|------|-------------|
| `bucket` | string | GCS bucket name |
| `credentials` | object | Service account credentials |

**Amazon S3:**

| Field | Type | Description |
|-------|------|-------------|
| `access_key_id` | string | AWS access key |
| `secret_access_key` | string | AWS secret key |
| `region` | string | AWS region |
| `bucket` | string | S3 bucket name |
| `base_url` | string | Optional custom endpoint |

**Qdrant** (unavailable: create, test, and an update that keeps the type answer `400`):

| Field | Type | Description |
|-------|------|-------------|
| `base_url` | string | Qdrant server URL |
| `api_key` | string | API key |
| `port` | number | Port (default: 6333) |
| `collection` | string | Collection name |

**Azure Blob Storage, Postgres, BigQuery, Snowflake and Pinecone:** see `DatastoreAzureBlobStorageConfig`, `DatastorePostgresConfig`, `DatastoreBigQueryConfig`, `DatastoreSnowflakeConfig` and `DatastorePineconeConfig` in the [public OpenAPI spec](https://api.truto.one/schema/openapi.yml).

## Response

`GET /datastore/:id` returns the datastore directly (with credentials stripped):

```json
{
  "id": "ds01...",
  "type": "s3",
  "label": "Sync exports",
  "config": {
    "access_key_id": "AKIA...",
    "region": "us-east-1",
    "bucket": "truto-sync"
  },
  "environment_id": "9c2e...",
  "created_at": "2024-09-01 10:00:00",
  "updated_at": "2024-09-01 10:00:00"
}
```

Note that `api_key`, `secret_access_key`, and similar credential fields are not present in `config` for `GET` responses — they are write-only.

`GET /datastore` uses the standard list envelope. `POST /datastore/:id/test/:method` returns `{ "success": true }` on success or an error envelope on failure.

## Gotchas

- Datastore credentials are stripped from GET responses.
- Test operations (`POST /:id/test/:method`) work for every supported type. A `mongo_data_api` or `qdrant` datastore returns `400`. `truto datastores test` calls `listObjects`, so it tests only S3, GCS and Azure Blob Storage; test Postgres, BigQuery, Snowflake and Pinecone with `POST /datastore/:id/test/testConnection`.
- PATCH merges the existing config with the new values (deep merge), then validates the merged result.
