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
    return new Response(JSON.stringify({ error: 'missing id' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  const { data: tournament, error } = await supabase
    .from('tournaments')
    .select('title, tournament_date, venue_name, venue_address, format, tournament_type, gender')
    .eq('id', tournamentId)
    .single();

  if (error || !tournament) {
    return new Response(JSON.stringify({ error: 'not found' }), {
      status: 404,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  return new Response(JSON.stringify({ id: tournamentId, ...tournament }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
});
