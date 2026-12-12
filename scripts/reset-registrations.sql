-- Reset all team registrations (internal and external) to zero.
-- Keeps: applicant accounts, sessions, forms/workflows, judges, rubric, site.
-- Removes: every team, its files, payments, consent, Round 1 projects,
--          scores, saved drafts. Team numbers restart from 1.
-- PERMANENT. Export the registrations first.
-- Run in the TiDB Cloud SQL editor (or any MySQL client) on the production DB.

-- 1. Look before deleting:
SELECT track, COUNT(*) AS teams FROM competition_teams GROUP BY track;
SELECT COUNT(*) AS applications FROM applicant_applications;

-- 2. Delete:
START TRANSACTION;

-- Files attached to teams, member IDs, and submissions
DELETE c FROM attachment_chunks c
  JOIN attachments a ON a.id = c.attachmentId
  WHERE a.parentType IN ('competition_team', 'competition_identity', 'competition_submission');
DELETE FROM attachments
  WHERE parentType IN ('competition_team', 'competition_identity', 'competition_submission');

-- Judging scores, then Round 1 / finalist / consent submissions
DELETE FROM competition_scores;
DELETE FROM competition_submissions;

-- Saved drafts and applications (accounts stay)
DELETE FROM applicant_draft_chunks;
DELETE FROM applicant_applications;

-- Email conversations stay, but no longer point at a team
UPDATE email_threads SET teamId = NULL WHERE teamId IS NOT NULL;

-- The teams themselves, and team numbers back to the start
DELETE FROM competition_teams;
UPDATE competition_counters SET `next` = 0;

COMMIT;

-- 3. Check: both should show 0
SELECT COUNT(*) AS teams_left FROM competition_teams;
SELECT COUNT(*) AS applications_left FROM applicant_applications;
