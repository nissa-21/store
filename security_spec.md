# Security Specification: NISSA Manual Repair Quotes

## 1. Data Invariants
1. A `ManualQuote` can only be created, listed, deleted, or modified (other than client acceptance) by an authenticated, email-verified admin (`isAdmin()`).
2. `/manualQuotes/{quoteId}` contains ZERO customer PII and ZERO unlock credentials (`unlockCode`, `unlockPattern`).
3. A client with the unguessable `quoteId` can `get` `/manualQuotes/{quoteId}` (never `list` the collection) and can atomically submit `/manualQuotes/{quoteId}/submissions/clientData` ONCE when transitioning parent status from `pendiente` -> `aceptado`.
4. `/manualQuotes/{quoteId}/submissions/{submissionId}` can ONLY be read (`get`, `list`), updated, or deleted by `isAdmin()`. Clients cannot read back submitted PII or device PIN/pattern credentials.
5. All timestamps (`createdAt`, `updatedAt`, `acceptedAt`, `submittedAt`) MUST equal `request.time`.
6. Document IDs (`quoteId`, `submissionId`) MUST pass `isValidId()` (`^[a-zA-Z0-9_\-]+$`, `size <= 128`).
7. `unlockPattern` arrays are strictly bounded (`size() <= 9`, integers when non-empty).

## 2. "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. Unauthenticated `list` on `/manualQuotes` -> DENIED (no public listing).
2. Unauthenticated `get` on `/manualQuotes/{quoteId}/submissions/clientData` -> DENIED (PII/PIN isolation).
3. Signed-in non-admin user `get` on `/manualQuotes/{quoteId}/submissions/clientData` -> DENIED.
4. Spoofed admin email with `email_verified: false` attempting `list` on `/manualQuotes` -> DENIED.
5. Client attempting `create` on `/manualQuotes/new_id` -> DENIED.
6. Client attempting `update` on `/manualQuotes/{quoteId}` to change `estimatedPrice` or `repairTitle` -> DENIED.
7. Client attempting `update` on `/manualQuotes/{quoteId}` to set `status: 'aceptado'` WITHOUT creating `/submissions/clientData` in the same batch -> DENIED (`existsAfter` guard).
8. Client attempting `create` on `/manualQuotes/{quoteId}/submissions/clientData` WITHOUT transitioning parent `status` to `'aceptado'` -> DENIED (`getAfter` guard).
9. Client attempting `create` on `/manualQuotes/{quoteId}/submissions/otherId` (not `'clientData'`) -> DENIED.
10. Client attempting to re-submit `/submissions/clientData` on an already `'aceptado'` quote -> DENIED.
11. Client attempting shadow-field injection (`isAdmin: true`, `discount: 99`) in either document -> DENIED (`hasOnly` guard).
12. Client submitting poisoned oversized strings (`customerName` > 120 chars, `quoteId` > 128 chars, `unlockPattern` > 9 elements) or client-forged timestamp (`submittedAt != request.time`) -> DENIED.
