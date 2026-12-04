import { serve } from 'https://deno.land/std@0.177.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const serviceKey  = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const anonKey     = Deno.env.get('SUPABASE_ANON_KEY')!

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  })

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json({ error: 'Unauthorized' }, 401)

  // Use caller client + get_my_role() RPC (SECURITY DEFINER, bypasses RLS)
  const caller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { autoRefreshToken: false, persistSession: false }
  })

  const { data: role, error: roleErr } = await caller.rpc('get_my_role')
  if (roleErr || role !== 'admin') {
    const detail = roleErr ? roleErr.message : `role=${role}`
    return json({ error: 'Forbidden: admin role required', detail }, 403)
  }

  const url  = new URL(req.url)
  const path = url.pathname.replace(/.*admin-users/, '')

  // ── GET / ─────────────────────────────────────────────────────────────────
  if (req.method === 'GET' && (path === '' || path === '/')) {
    const { data: roles, error } = await admin
      .from('user_roles')
      .select('user_id, role, created_at')
      .order('created_at', { ascending: true })
    if (error) return json({ error: error.message }, 500)

    const { data: authUsers, error: authErr } = await admin.auth.admin.listUsers()
    if (authErr) return json({ error: authErr.message }, 500)

    const emailMap: Record<string, string> = {}
    for (const u of authUsers.users) emailMap[u.id] = u.email ?? ''

    const users = roles.map((r: any) => ({
      user_id:    r.user_id,
      email:      emailMap[r.user_id] ?? '(sin email)',
      role:       r.role,
      created_at: r.created_at,
    }))
    return json({ users })
  }

  // ── POST /invite ──────────────────────────────────────────────────────────
  if (req.method === 'POST' && path === '/invite') {
    const body = await req.json().catch(() => ({}))
    const { email, role: invRole } = body
    if (!email || !invRole) return json({ error: 'email and role required' }, 400)
    if (!['editor','visualizador'].includes(invRole)) return json({ error: 'role must be editor or visualizador' }, 400)

    // Create user without sending email (avoids Supabase email rate limits)
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
    })
    if (createErr) return json({ error: createErr.message }, 500)

    const { error: roleInsertErr } = await admin
      .from('user_roles')
      .upsert({ user_id: created.user.id, role: invRole }, { onConflict: 'user_id' })
    if (roleInsertErr) return json({ error: roleInsertErr.message }, 500)

    // Generate magic link so admin can share it manually (no email sent)
    const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
      type: 'magiclink',
      email,
      options: { redirectTo: 'https://siscu30.github.io/app-manuales/' }
    })
    const setupLink = linkErr ? null : (linkData as any)?.properties?.action_link

    return json({ success: true, user_id: created.user.id, email, role: invRole, setup_link: setupLink })
  }

  // ── PATCH /role ───────────────────────────────────────────────────────────
  if (req.method === 'PATCH' && path === '/role') {
    const body = await req.json().catch(() => ({}))
    const { user_id, role: newRole } = body
    if (!user_id || !newRole) return json({ error: 'user_id and role required' }, 400)
    if (!['admin','editor','visualizador'].includes(newRole)) return json({ error: 'invalid role' }, 400)

    const { error } = await admin.from('user_roles').update({ role: newRole }).eq('user_id', user_id)
    if (error) return json({ error: error.message }, 500)
    return json({ success: true })
  }

  // ── DELETE /:user_id ──────────────────────────────────────────────────────
  const deleteMatch = path.match(/^\/([0-9a-f-]{36})$/)
  if (req.method === 'DELETE' && deleteMatch) {
    const userId = deleteMatch[1]
    const { data: { user: callerUser } } = await caller.auth.getUser()
    if (callerUser?.id === userId) return json({ error: 'Cannot delete yourself' }, 400)

    const { error: delRoleErr } = await admin.from('user_roles').delete().eq('user_id', userId)
    if (delRoleErr) return json({ error: delRoleErr.message }, 500)

    const { error: delAuthErr } = await admin.auth.admin.deleteUser(userId)
    if (delAuthErr) return json({ error: delAuthErr.message }, 500)

    return json({ success: true })
  }

  return json({ error: 'Not found' }, 404)
})

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}
