# Staff erasure and registration blocks

Staff registration checks a purpose-scoped SHA-256 email digest in `settings`.
The setting key is `staffBlockKey(normalizedEmail)` and its value is
`staff-registration-denied`. No profile or plain email belongs in that record.

The check runs before account creation through Add person, invite creation,
invite acceptance and shared join links. Applicant/competitor accounts are
separate and are not subject to this staff-only check. The block follows the
email address; it cannot identify someone using an unrelated email.

Before erasing a staff account, verify and preserve assignment ownership,
remove sessions/reset credentials, clean personal references and invitations,
and insert the registration block in the same database transaction as deletion.
Never delete competitor accounts or competition submissions as part of staff erasure.
A database administrator must explicitly remove the digest record to lift a block.
