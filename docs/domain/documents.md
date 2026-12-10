# Documents

Photos and PDFs on a care recipient's profile (ID, insurance card, DNR, other), encrypted on the device. Later parts (the vendor, offline files, files on entries) are held under `documents-later`.

## Decisions

- ✅ **Seams, no vendor yet:** `packages/data/src/files/` holds `fileStore()` and `keyService()`. Both are null on staging and production until a vendor is picked (B-1787), and every caller treats null as `storageUnavailable`. In dev the local stand-in keeps the bytes in `FILES_DIR` (or the OS temp dir). Its links are `/dev/files/<key>?t=<expiry>.<HMAC>` (key, method, expiry under `linkSubkey("dev-files")`) and last 10 minutes. The stand-in key service seals under `FILES_MASTER_KEY`, with the group id as associated data.
- ✅ **Storage keys** are random UUIDs: no health words, no path escapes.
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
  - The sizes (`FILE_KEY_BYTES`, `SEAL_IV_BYTES`, `SEAL_TAG_BYTES`, `SEAL_OVERHEAD`) live once in `documentRules`, with `begin`'s cap `MAX_SEALED_BYTES`.
- ✅ **Preparing a file:** the device checks the type by its first bytes. It redraws images and HEIC as JPEG (quality 0.85, at most 2000 px, a 320 px preview), which drops the location data. PDFs pass through unchanged. An undecodable HEIC is `heicUnsupported`.
- ✅ **Sync:** members get the `directive` and `other` rows, and writers also get `id` and `insurance`. Only `ready` rows come down, and nothing goes up. The device reads `documentsQuery` and `useDocuments` (`lib/documents/documents.sync.ts`). `scripts/project/check-areas.d/documents` sends `*.sync.ts` to roundtrip, whose sync matrix has a `recipient_document` row.
- ✅ **On the profile:** `DocumentsSection` (`components/documents/`) is the band after Conditions, filtered again by `documentVisibleTo`; a viewer with nothing visible gets no band. `groupKeyFor(groupId)` keeps one group key per tab in a module map (🟡 not cleared on sign-out, B-1824). A preview that fails is logged with its document id only and shows the kind icon.
- ✅ **Adding:** `addDocument(db, …)` (`lib/documents/addDocument.ts`) prepares, seals the file and preview under a new file key, wraps it with the document id, then `begin` with a device-made id, PUTs each blob, `confirm`, and waits for the row (`waitForDocument`). It returns typed refusals (device: `notAllowedType`, `heicUnsupported`, `tooLarge`, `uploadFailed`; service: its `documentService:*` codes), shown through the catalog and `errorText`. The sheet is `profile/documents/new` (writers only; Save online only); offline, the band's Add is a disabled button saying it needs a connection. `groupKeyFor` lives in `lib/documents/groupKey.ts`. A failed PUT leaves a pending row counted for an hour (B-1817).
- ✅ **Opening and removing:** the sheet `profile/documents/:documentId` (`appUrls.document`) sends a missing, removed or hidden kind back to the profile. `openDocument` (`lib/documents/`) decrypts with `FILE_AAD`, re-sniffs the bytes and refuses (`mismatch`) a type that disagrees with the row's `mime`; the blob URL has that fixed type and is revoked when the sheet closes. An image shows in the sheet; a PDF is decrypted when the sheet opens (phones block a new tab opened after an await) and opens through a link with `target="_blank"` in the phone's viewer. Opening needs a connection. Remove (writers, online) is `removeDocument`: `documents.remove`, then `recordAction` with Undo through `documents.restore`, no confirm. 🟡 Real-phone PDF and HEIC checks are the user's.
- ✅ **Storage used:** `StorageUsage` is a card on group details (`scope="group"`) and account settings (`scope="person"`), hidden offline, loading or failed (logged). The person's total is asked through any group on the device (🟡 none, no card: B-1826).
- ✅ **Tests:** browser tests end in `.browser.test.tsx` (the only suffix the tooling knows). `apps/web/test/fixtures.ts` has `recipientDocument()`. The profile world's `documentsWorld.tsx` is the stand-in server and byte store (`files.example.test`), reading every limit from `documentRules`.
