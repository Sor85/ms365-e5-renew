-- name: DueJobs :many
SELECT j.account,j.generation,j.failures,a.username,a.client,a.delegated,a.credential
FROM jobs j JOIN accounts a ON a.id=j.account JOIN users u ON u.id=a.owner
WHERE j.due<=? AND u.status=1 ORDER BY j.due LIMIT 4;

-- name: PendingAlerts :many
SELECT account,channel,kind,attempt FROM alerts WHERE due<=? ORDER BY due LIMIT 8;
