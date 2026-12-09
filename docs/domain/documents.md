# Documents

Photos and PDFs on a care recipient's profile (ID, insurance card, DNR, other), encrypted on the device. 🟡 The rest of the topic is in flight (`plans/documents-plan.md`).

## Decisions

- ✅ **Seams, no vendor yet:** `packages/data/src/files/` holds `fileStore()` and `keyService()`. Both are null on staging and production until a vendor is picked (B-1787), and every caller treats null as `storageUnavailable`. In dev the local stand-in keeps the bytes in `FILES_DIR` (or the OS temp dir). Its links are `/dev/files/<key>?t=<expiry>.<HMAC>` (key, method, expiry under `linkSubkey("dev-files")`) and last 10 minutes. The stand-in key service seals under `FILES_MASTER_KEY`, with the group id as associated data.
- ✅ **Storage keys** are random UUIDs matching `[A-Za-z0-9_-]{1,100}`: no health words, and no path can escape the folder.
- ✅ **Tables** (migration `0073_documents`):
  - `group_file_key` holds one wrapped key per group. It cascades on the group's deletion, is `system` only and is never published to devices.
  - `recipient_document` has checks on `kind`, `mime`, `state` (`pending | ready`), the byte counts and the preview pair, and is published.
- ✅ **Who sees what:** `documentVisibleTo(kind, role)` (`@caretook/data/domain`). Writers see every kind; anyone else sees only `directive` and `other`.
- ✅ **Limits:** 20 MiB per file, 1 GiB per group, 2 GiB per person (1024-based). The only types allowed are JPEG, PNG, WebP and PDF.
- ✅ **Export:** `recipient_document` is exported as the kinds the member may see, without `wrappedKey`, `fileKey`, `previewKey` or `state`. `group_file_key` stays `never`, and its `wrapped_key` is in `PERSONAL_ACCESS_EXCLUDED`, so staff database roles can't read it. 🟡 Pending rows are still listed (B-1816).
- ✅ **Reads narrowed in SQL:** the model narrows by kind through `readWhere(authUser)`, a new optional hook in `baseModel` ANDed into `get`, `list` and the count. Roles that see the same kinds share one `kind IN (…) AND group_id IN (…)` clause.
- ✅ **Service** (`documentService`, oRPC `documents.*`, all online and `signedIn` in `CALL_LIMITS`):
  - `begin` locks the group and then the person, and counts live bytes: rows that are `ready`, or `pending` and begun within the last hour.
  - `confirm` is the adder's alone. On a size mismatch, it deletes the row and only then removes the objects, after the transaction commits.
  - `restore` is the remover's own Undo, and skips the limit check so Undo always works.
  - `links` returns `{ fileUrl, previewUrl, expiresIn }`, for ready rows only. Uploads are signed for `application/octet-stream`.
  - 🟡 Never-confirmed rows aren't swept (B-1817), and a retried `begin` gets `exists` (B-1818).
- ✅ **The envelope** (`apps/web/app/lib/documents/documentFile.ts`):
  - The device seals each file under its own 32-byte key with AES-256-GCM: a 12-byte IV, then the ciphertext, then a 16-byte tag. The associated data is `<id>:file` or `<id>:preview`.
  - It wraps the file key under the group key, with the document id as associated data.
  - The sizes (`FILE_KEY_BYTES`, `SEAL_IV_BYTES`, `SEAL_TAG_BYTES`, `SEAL_OVERHEAD`) live once in `documentRules`, for the device and for `begin`'s cap (`MAX_FILE_BYTES + SEAL_OVERHEAD`).
- ✅ **Preparing a file:** the device checks the type by its first bytes. It redraws images and HEIC as JPEG (quality 0.85, at most 2000 px, a 320 px preview), which drops the location data. PDFs pass through unchanged. An undecodable HEIC is `heicUnsupported`.
- ✅ **Sync:** members get the `directive` and `other` rows, and writers also get `id` and `insurance`. Only `ready` rows come down, and nothing goes up. The device reads `documentsQuery` and `useDocuments` (`lib/documents/documents.sync.ts`). `scripts/project/check-areas.d/documents` sends `*.sync.ts` to roundtrip, whose sync matrix has a `recipient_document` row.
- ✅ **Tests:** browser tests end in `.browser.test.tsx`, even without JSX: the check scripts, CI tiers and lint only know that suffix. `apps/web/test/fixtures.ts` has `recipientDocument()`.
