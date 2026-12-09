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
- ✅ **Export:** both tables are under `EXPORT_SPEC.never` until the model narrows reads by kind.
