-- Password reset codes are now stored as their SHA-256 hash (hex), like
-- session tokens. Hash the codes already in the table so links that were
-- emailed before this deploy keep working until they expire.
UPDATE `password_resets` SET `code` = LOWER(SHA2(`code`, 256)) WHERE CHAR_LENGTH(`code`) <> 64;

-- Every join link now expires. Links created as "never expires" get 90 days
-- from when they were made; an admin can make a new one.
UPDATE `invite_links` SET `expiresAt` = DATE_ADD(`createdAt`, INTERVAL 90 DAY) WHERE `expiresAt` IS NULL;

-- Shared rate-limit counters (see src/lib/rate-limit.ts).
CREATE TABLE `rate_limits` (
    `key` VARCHAR(191) NOT NULL,
    `hits` INTEGER NOT NULL DEFAULT 0,
    `expiresAt` DATETIME(3) NOT NULL,

    INDEX `rate_limits_expiresAt_idx`(`expiresAt`),
    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Stored copies of automated emails (reset links, team links) held working
-- secret links. Clear the stored body of those rows; subject, recipient and
-- delivery status stay. (Plain LIKE, so this runs the same on MySQL, MariaDB
-- and TiDB.)
UPDATE `email_messages`
SET `bodyText` = NULL, `bodyHtml` = NULL
WHERE `sentById` IS NULL AND `direction` = 'out'
  AND (`bodyText` LIKE '%/reset/%' OR `bodyText` LIKE '%/team/%' OR `bodyText` LIKE '%/invite/%' OR `bodyText` LIKE '%/join/%');
