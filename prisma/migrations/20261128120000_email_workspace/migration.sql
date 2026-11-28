-- CreateTable
CREATE TABLE `email_threads` (
    `id` VARCHAR(191) NOT NULL,
    `mailbox` VARCHAR(16) NOT NULL,
    `kind` VARCHAR(16) NOT NULL DEFAULT 'conversation',
    `subject` VARCHAR(300) NOT NULL,
    `status` VARCHAR(16) NOT NULL DEFAULT 'open',
    `participantEmail` VARCHAR(254) NOT NULL,
    `participantName` VARCHAR(200) NULL,
    `teamId` VARCHAR(191) NULL,
    `assigneeId` VARCHAR(191) NULL,
    `replyToken` VARCHAR(40) NOT NULL,
    `lastMessageAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `lastDirection` VARCHAR(8) NOT NULL DEFAULT 'in',
    `lastStaffReplyById` VARCHAR(191) NULL,
    `lastStaffReplyAt` DATETIME(3) NULL,
    `campaignId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `email_threads_replyToken_key`(`replyToken`),
    INDEX `email_threads_kind_status_lastMessageAt_idx`(`kind`, `status`, `lastMessageAt`),
    INDEX `email_threads_assigneeId_idx`(`assigneeId`),
    INDEX `email_threads_participantEmail_idx`(`participantEmail`),
    INDEX `email_threads_campaignId_idx`(`campaignId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `email_thread_reads` (
    `threadId` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `readAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `email_thread_reads_userId_idx`(`userId`),
    PRIMARY KEY (`threadId`, `userId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `email_messages` (
    `id` VARCHAR(191) NOT NULL,
    `threadId` VARCHAR(191) NULL,
    `direction` VARCHAR(8) NOT NULL,
    `status` VARCHAR(16) NOT NULL,
    `fromAddress` VARCHAR(254) NOT NULL,
    `fromName` VARCHAR(200) NULL,
    `toAddresses` JSON NOT NULL,
    `ccAddresses` JSON NULL,
    `subject` VARCHAR(300) NOT NULL,
    `bodyMarkdown` TEXT NULL,
    `bodyHtml` MEDIUMTEXT NULL,
    `bodyText` MEDIUMTEXT NULL,
    `messageIdHeader` VARCHAR(300) NULL,
    `inReplyTo` VARCHAR(300) NULL,
    `references` TEXT NULL,
    `providerId` VARCHAR(100) NULL,
    `idempotencyKey` VARCHAR(100) NULL,
    `sentById` VARCHAR(191) NULL,
    `campaignId` VARCHAR(191) NULL,
    `error` TEXT NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `nextAttemptAt` DATETIME(3) NULL,
    `sentAt` DATETIME(3) NULL,
    `deliveredAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `email_messages_messageIdHeader_key`(`messageIdHeader`),
    UNIQUE INDEX `email_messages_providerId_key`(`providerId`),
    UNIQUE INDEX `email_messages_idempotencyKey_key`(`idempotencyKey`),
    INDEX `email_messages_threadId_createdAt_idx`(`threadId`, `createdAt`),
    INDEX `email_messages_status_nextAttemptAt_idx`(`status`, `nextAttemptAt`),
    INDEX `email_messages_campaignId_idx`(`campaignId`),
    INDEX `email_messages_direction_status_createdAt_idx`(`direction`, `status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `email_campaigns` (
    `id` VARCHAR(191) NOT NULL,
    `mailbox` VARCHAR(16) NOT NULL DEFAULT 'support',
    `subject` VARCHAR(300) NOT NULL,
    `bodyMarkdown` TEXT NOT NULL,
    `audience` JSON NOT NULL,
    `status` VARCHAR(16) NOT NULL DEFAULT 'draft',
    `recipientCount` INTEGER NOT NULL DEFAULT 0,
    `sentCount` INTEGER NOT NULL DEFAULT 0,
    `failedCount` INTEGER NOT NULL DEFAULT 0,
    `createdById` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `email_campaigns_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `email_notes` (
    `id` VARCHAR(191) NOT NULL,
    `threadId` VARCHAR(191) NOT NULL,
    `authorId` VARCHAR(191) NOT NULL,
    `body` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `email_notes_threadId_createdAt_idx`(`threadId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `email_templates` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `subject` VARCHAR(300) NOT NULL,
    `bodyMarkdown` TEXT NOT NULL,
    `createdById` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `email_suppressions` (
    `email` VARCHAR(254) NOT NULL,
    `reason` VARCHAR(16) NOT NULL,
    `detail` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`email`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `email_events` (
    `id` VARCHAR(120) NOT NULL,
    `source` VARCHAR(16) NOT NULL,
    `type` VARCHAR(60) NOT NULL,
    `payload` JSON NOT NULL,
    `receivedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `email_events_source_receivedAt_idx`(`source`, `receivedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

