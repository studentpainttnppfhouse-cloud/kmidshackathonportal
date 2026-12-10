CREATE TABLE `applicant_draft_chunks` (
  `applicationId` VARCHAR(64) NOT NULL,
  `question` VARCHAR(64) NOT NULL,
  `idx` INTEGER NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `mime` VARCHAR(120) NOT NULL,
  `bytes` MEDIUMBLOB NOT NULL,
  PRIMARY KEY (`applicationId`, `question`, `idx`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
