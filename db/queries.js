import pg from 'pg';

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('railway') ? { rejectUnauthorized: false } : false,
});

export async function createCall({ callSid, fromNumber, briefing }) {
  const { rows } = await pool.query(
    `INSERT INTO calls (call_sid, from_number, briefing) VALUES ($1, $2, $3) RETURNING id`,
    [callSid, fromNumber, briefing],
  );
  return rows[0].id;
}

export async function endCall(callId, { transcript, durationSeconds }) {
  await pool.query(
    `UPDATE calls SET ended_at = NOW(), duration_seconds = $1, transcript = $2 WHERE id = $3`,
    [durationSeconds, JSON.stringify(transcript), callId],
  );
}

export async function logCorrection(callId, { original, corrected, errorType, explanation }) {
  await pool.query(
    `INSERT INTO grammar_corrections (call_id, original, corrected, error_type, explanation)
     VALUES ($1, $2, $3, $4, $5)`,
    [callId, original, corrected, errorType, explanation],
  );
}

export async function logVocabulary(callId, { word, meaning, example }) {
  await pool.query(
    `INSERT INTO vocabulary (call_id, word, meaning, example) VALUES ($1, $2, $3, $4)`,
    [callId, word, meaning, example],
  );
}

export async function logTopic(callId, { category, headline, summary, sourceUrl }) {
  await pool.query(
    `INSERT INTO news_topics (call_id, category, headline, summary, source_url)
     VALUES ($1, $2, $3, $4, $5)`,
    [callId, category, headline, summary, sourceUrl],
  );
}

export async function getCallSummary(callId) {
  const [corrections, vocab, topics, call] = await Promise.all([
    pool.query(`SELECT * FROM grammar_corrections WHERE call_id = $1 ORDER BY id`, [callId]),
    pool.query(`SELECT * FROM vocabulary WHERE call_id = $1 ORDER BY id`, [callId]),
    pool.query(`SELECT * FROM news_topics WHERE call_id = $1 ORDER BY id`, [callId]),
    pool.query(`SELECT * FROM calls WHERE id = $1`, [callId]),
  ]);
  return {
    corrections: corrections.rows,
    vocabulary: vocab.rows,
    topics: topics.rows,
    call: call.rows[0],
  };
}

export async function bumpStreak(userPhone) {
  const today = new Date().toISOString().slice(0, 10);
  const { rows } = await pool.query(
    `INSERT INTO progress (user_phone, streak_days, total_calls, last_call_date)
     VALUES ($1, 1, 1, $2)
     ON CONFLICT (user_phone) DO UPDATE
       SET total_calls = progress.total_calls + 1,
           streak_days = CASE
             WHEN progress.last_call_date = $2 THEN progress.streak_days
             WHEN progress.last_call_date = $2::date - INTERVAL '1 day' THEN progress.streak_days + 1
             ELSE 1
           END,
           last_call_date = $2,
           updated_at = NOW()
     RETURNING streak_days, total_calls`,
    [userPhone, today],
  );
  return rows[0];
}
