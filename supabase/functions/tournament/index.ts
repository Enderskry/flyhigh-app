import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const url = new URL(req.url);
  const tournamentId = url.searchParams.get('id');

  if (!tournamentId) {
    return new Response(page404(), {
      status: 404,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  const { data: tournament, error } = await supabase
    .from('tournaments')
    .select('title, tournament_date, location, format, tournament_type, gender')
    .eq('id', tournamentId)
    .single();

  if (error || !tournament) {
    return new Response(page404(), {
      status: 404,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }

  const deepLink = `flyhigh://tournament/${tournamentId}`;
  const dateLabel = tournament.tournament_date
    ? new Date(tournament.tournament_date).toLocaleDateString('fr-FR', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : '';

  return new Response(pageTournament({ tournament, deepLink, dateLabel }), {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
});

function pageTournament({ tournament, deepLink, dateLabel }: {
  tournament: { title: string; location?: string; format: string; tournament_type: string; gender: string };
  deepLink: string;
  dateLabel: string;
}) {
  const typeEmoji: Record<string, string> = { beach: '🏖️', green: '🌱', indoor: '🏢' };
  const emoji = typeEmoji[tournament.tournament_type] ?? '🏐';
  const genderLabel = tournament.gender === 'mixed' ? 'Mixte' : tournament.gender === 'male' ? 'Masculin' : 'Féminin';

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${tournament.title} — FlyHigh</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #f8fafc; color: #1a1a2e; display: flex; justify-content: center; align-items: flex-start; min-height: 100vh; padding: 40px 16px; }
    .card { background: white; border-radius: 16px; padding: 32px 24px; max-width: 400px; width: 100%; box-shadow: 0 4px 24px rgba(0,0,0,0.08); }
    .brand { font-size: 18px; font-weight: 700; color: #6366f1; margin-bottom: 24px; }
    .emoji { font-size: 32px; margin-bottom: 8px; }
    h1 { font-size: 22px; font-weight: 700; margin-bottom: 16px; line-height: 1.3; }
    .meta { display: flex; flex-direction: column; gap: 6px; margin-bottom: 28px; color: #64748b; font-size: 15px; }
    .btn { display: block; background: #6366f1; color: white; text-align: center; padding: 14px; border-radius: 12px; font-size: 16px; font-weight: 600; text-decoration: none; margin-bottom: 12px; }
    .fallback { display: none; text-align: center; margin-top: 20px; }
    .fallback p { color: #94a3b8; font-size: 14px; margin-bottom: 12px; }
    .store-links { display: flex; justify-content: center; gap: 16px; }
    .store-links a { color: #6366f1; font-size: 14px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="brand">🏐 FlyHigh</div>
    <div class="emoji">${emoji}</div>
    <h1>${tournament.title}</h1>
    <div class="meta">
      ${dateLabel ? `<span>📅 ${dateLabel}</span>` : ''}
      ${tournament.location ? `<span>📍 ${tournament.location}</span>` : ''}
      <span>👥 ${tournament.format} · ${genderLabel}</span>
    </div>
    <a class="btn" href="${deepLink}">Ouvrir dans FlyHigh</a>
    <div class="fallback" id="fallback">
      <p>Pas encore l'application ?</p>
      <div class="store-links">
        <a href="#">App Store</a>
        <a href="#">Google Play</a>
      </div>
    </div>
  </div>
  <script>
    window.location = '${deepLink}';
    setTimeout(function() {
      document.getElementById('fallback').style.display = 'block';
    }, 2000);
  </script>
</body>
</html>`;
}

function page404() {
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><title>Tournoi introuvable</title></head><body style="font-family:sans-serif;text-align:center;padding:60px"><h1>🏐</h1><p>Tournoi introuvable.</p></body></html>`;
}
