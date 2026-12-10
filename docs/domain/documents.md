# Documents

Photos and PDFs on a care recipient's profile (ID, insurance card, DNR, other), encrypted on the device. Later parts (the vendor, offline files, files on entries) are held under `documents-later`.

## Decisions

- ✅ **Seams, no vendor yet:** `packages/data/src/files/` holds `fileStore()` and `keyService()`. Both are null on staging and production until a vendor is picked (B-1787): callers answer `storageUnavailable`. In dev the local stand-in keeps the bytes in `FILES_DIR` (or the OS temp dir). Its links are `/dev/files/<key>?t=<expiry>.<HMAC>` (key, method, expiry under `linkSubkey("dev-files")`) and last 10 minutes. The stand-in key service seals under `FILES_MASTER_KEY`, with the group id as associated data.
- ✅ **Storage keys** are random UUIDs: no health words, no path escapes.
- ✅ **Tables** (migration `0073_documents`):
  - `group_file_key` holds one wrapped key per group. It cascades with the group, is `system` only and never published.
  - `recipient_document` has checks on `kind`, `mime`, `state` (`pending | ready`), the byte counts and the preview pair, and is published.
- ✅ **Who sees what:** `documentVisibleTo(kind, role)` (`@caretook/data/domain`). Writers see every kind; anyone else sees only `directive` and `other`.
- ✅ **Limits:** 20 MiB per file, 1 GiB per group, 2 GiB per person (1024-based). The only types allowed are JPEG, PNG, WebP and PDF.
- ✅ **Export:** `recipient_document` is exported as the kinds the member may see, without `wrappedKey`, `fileKey`, `previewKey` or `state`. `group_file_key` stays `never`, and its `wrapped_key` is in `PERSONAL_ACCESS_EXCLUDED`, so staff database roles can't read it. Only `ready` rows (`table`'s `rows`).
- ✅ **Reads narrowed in SQL:** the model narrows by kind through `readWhere(authUser)`, a new optional hook in `baseModel` ANDed into `get`, `list` and the count. Roles seeing the same kinds share one clause.
- ✅ **Service** (`documentService`, oRPC `documents.*`, all online and `signedIn` in `CALL_LIMITS`):
  - `begin` locks the group and then the person, and counts live bytes: rows that are `ready`, or `pending` and begun within the last hour.
  - `confirm` is the adder's alone. On a size mismatch, it deletes the row and only then removes the objects, after the transaction commits.
  - `restore` is the remover's own Undo, and skips the limit check so Undo always works.
  - `links` returns `{ fileUrl, previewUrl, expiresIn }`, for ready rows only. Uploads are signed for `application/octet-stream`.
  - A repeated `begin` gets fresh links only for the adder's own unremoved pending row within the hold whose declared fields all match (`ownPending`); else `exists`. 🟡 Never-confirmed rows aren't swept (B-1817, `documents-later`).
- ✅ **The envelope** (`apps/web/app/lib/documents/documentFile.ts`):
  - The device seals each file under its own 32-byte key with AES-256-GCM: a 12-byte IV, then the ciphertext, then a 16-byte tag. The associated data is `<id>:file` or `<id>:preview`.
  - It wraps the file key under the group key, with the document id as associated data.
  - The sizes (`FILE_KEY_BYTES`, `SEAL_IV_BYTES`, `SEAL_TAG_BYTES`, `SEAL_OVERHEAD`) live once in `documentRules`, with `begin`'s cap `MAX_SEALED_BYTES`.
- ✅ **Preparing a file:** the device sniffs the type, then redraws images and HEIC as JPEG (quality 0.85, at most 2000 px, a 320 px preview), which drops the location data. PDFs pass through unchanged. An undecodable HEIC is `heicUnsupported`.
- ✅ **Sync:** members get the `directive` and `other` rows, and writers also get `id` and `insurance`. Only `ready` rows come down, and nothing goes up. The device reads `documentsQuery` and `useDocuments` (`lib/documents/documents.sync.ts`). `check-areas.d/documents` sends `*.sync.ts` to roundtrip (its matrix has `recipient_document`).
- ✅ **On the profile:** `DocumentsSection` (`components/documents/`) is the band after Conditions, filtered again by `documentVisibleTo`; a viewer with nothing visible gets no band. `groupKeyFor(groupId)` (`lib/documents/groupKey.ts`) keeps one group key per tab in memory; `forgetUserData` clears it (`forgetGroupKeys`). A failed preview is logged (document id only) and shows the kind icon.
- ✅ **Adding:** `addDocument(db, …)` (`lib/documents/addDocument.ts`) prepares, seals the file and preview under a new file key, wraps it with the document id, then `begin` with a device-made id, PUTs each blob, `confirm`, and waits up to 5 s for the row (`waitForDocument`; not there, a toast). It returns typed refusals (device: `notAllowedType`, `heicUnsupported`, `tooLarge`, `uploadFailed`; service: its `documentService:*` codes), shown through the catalog and `errorText`. The sheet is `profile/documents/new` (writers only; Save online only); offline, the band's Add is a disabled button saying it needs a connection. A failed PUT leaves a pending row counted for an hour (B-1817).
- ✅ **Opening and removing:** the sheet `profile/documents/:documentId` (`appUrls.document`) sends a missing, removed or hidden kind back to the profile. `openDocument` (`lib/documents/`) decrypts with `FILE_AAD`, re-sniffs the bytes and refuses (`mismatch`) a type that disagrees with the row's `mime`; the blob URL has that fixed type and is revoked when the sheet closes. A PDF is decrypted as the sheet opens (phones block a tab opened after an await) and opens by a `target="_blank"` link. Opening needs a connection. A refused Remove clears its mark, so a later removal elsewhere shows `DocumentGone`. Remove (writers, online) is `removeDocument`: `documents.remove`, then `recordAction` with Undo through `documents.restore`, no confirm. 🟡 Real-phone PDF and HEIC checks are the user's.
- ✅ **Storage used:** `StorageUsage` is a card on group details (`scope="group"`) and account settings (`scope="person"`), hidden offline, loading or failed (logged). The person's total goes through a group on the device (🟡 none, no card: B-1826).
- ✅ **Tests:** browser tests end in `.browser.test.tsx` (the only suffix the tooling knows). `apps/web/test/fixtures.ts` has `recipientDocument()`. The profile world's `documentsWorld.tsx` is the stand-in server and byte store (`files.example.test`), reading every limit from `documentRules`.
