// Supabase Edge Function: Bilo External REST API & Webhook Dispatcher
// Routes:
//   Projects API: GET /projects, GET /projects/:id, PATCH /projects/:id
//   Tasks API:    GET /projects/:id/tasks, POST /projects/:id/tasks, GET /tasks/:id, PATCH /tasks/:id, DELETE /tasks/:id
//   Comments API: GET /tasks/:id/comments, POST /tasks/:id/comments, DELETE /comments/:id
//
// Authentication: Authorization: Bearer bilo_live_<key> (validated via SHA-256 against project_api_keys)

// @ts-ignore Deno runtime import
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS'
};

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hashBuffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hmacSha256Hex(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(sig))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

async function dispatchProjectWebhooks(
  supabase: any,
  projectId: string,
  event: string,
  data: Record<string, any>
) {
  const { data: hooks } = await supabase
    .from('project_webhooks')
    .select('*')
    .eq('project_id', projectId)
    .eq('active', true);

  if (!hooks || hooks.length === 0) return;

  const envelope = {
    id: crypto.randomUUID(),
    event,
    timestamp: new Date().toISOString(),
    project_id: projectId,
    data
  };
  const body = JSON.stringify(envelope);

  for (const hook of hooks) {
    if (!Array.isArray(hook.events) || !hook.events.includes(event)) continue;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Bilo-Event': event,
      'X-Bilo-Delivery': envelope.id
    };
    if (hook.secret) {
      headers['X-Bilo-Signature'] = `sha256=${await hmacSha256Hex(hook.secret, body)}`;
    }

    let statusCode: number | null = null;
    let success = false;
    let errorMessage: string | null = null;
    try {
      const res = await fetch(hook.url, { method: 'POST', headers, body });
      statusCode = res.status;
      success = res.ok;
      if (!res.ok) errorMessage = `HTTP ${res.status}`;
    } catch (e: any) {
      errorMessage = e?.message || 'Network delivery error';
    }

    await supabase.from('webhook_deliveries').insert([{
      webhook_id: hook.id,
      project_id: projectId,
      event,
      payload: envelope,
      status_code: statusCode,
      success,
      error_message: errorMessage
    }]);

    await supabase.from('project_webhooks').update({
      last_triggered_at: new Date().toISOString(),
      last_status_code: statusCode
    }).eq('id', hook.id);
  }
}

function json(body: any, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

// @ts-ignore Deno.serve
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  // @ts-ignore Deno.env
  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  // @ts-ignore Deno.env
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const supabase = createClient(supabaseUrl, serviceKey);

  const authHeader = req.headers.get('authorization') || '';
  const rawToken = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!rawToken) {
    return json({ error: 'Missing Authorization Bearer API key' }, 401);
  }

  const keyHash = await sha256Hex(rawToken);
  const { data: apiKey } = await supabase
    .from('project_api_keys')
    .select('*')
    .eq('key_hash', keyHash)
    .is('revoked_at', null)
    .maybeSingle();

  if (!apiKey) {
    return json({ error: 'Invalid or revoked API key' }, 401);
  }

  const scopedProjectId: string = apiKey.project_id;
  await supabase.from('project_api_keys').update({ last_used_at: new Date().toISOString() }).eq('id', apiKey.id);

  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/bilo-api/, '').replace(/\/+$/, '') || '/';
  const segments = path.split('/').filter(Boolean);

  try {
    // --- PROJECTS API ---
    if (segments[0] === 'projects') {
      if (segments.length === 1 && req.method === 'GET') {
        const { data, error } = await supabase.from('projects').select('*').eq('id', scopedProjectId);
        return error ? json({ error: error.message }, 400) : json({ data });
      }
      const projectId = segments[1];
      if (projectId !== scopedProjectId) {
        return json({ error: 'API key is not authorized for this project' }, 403);
      }
      if (segments.length === 2 && req.method === 'GET') {
        const { data, error } = await supabase.from('projects').select('*').eq('id', projectId).single();
        return error ? json({ error: error.message }, 404) : json({ data });
      }
      if (segments.length === 2 && req.method === 'PATCH') {
        const body = await req.json();
        const { data, error } = await supabase
          .from('projects')
          .update({ name: body.name, description: body.description, status: body.status, updated_at: new Date().toISOString() })
          .eq('id', projectId)
          .select()
          .single();
        return error ? json({ error: error.message }, 400) : json({ data });
      }
      // GET/POST /projects/:id/tasks
      if (segments.length === 3 && segments[2] === 'tasks') {
        if (req.method === 'GET') {
          const { data, error } = await supabase
            .from('tasks')
            .select('*')
            .eq('project_id', projectId)
            .is('deleted_at', null)
            .order('created_at', { ascending: false });
          return error ? json({ error: error.message }, 400) : json({ data });
        }
        if (req.method === 'POST') {
          const body = await req.json();
          const payload = {
            project_id: projectId,
            title: body.title || 'Untitled Task',
            description: body.description || '',
            status: body.status || 'Backlog',
            priority: body.priority || 'medium',
            type: body.type || 'task',
            assignee: body.assignee || null,
            due_date: body.due_date || null,
            completed: false
          };
          const { data, error } = await supabase.from('tasks').insert([payload]).select().single();
          if (error) return json({ error: error.message }, 400);
          await dispatchProjectWebhooks(supabase, projectId, 'task.created', { task: data });
          return json({ data }, 201);
        }
      }
    }

    // --- TASKS API ---
    if (segments[0] === 'tasks') {
      if (segments.length === 1 && req.method === 'GET') {
        const { data, error } = await supabase
          .from('tasks')
          .select('*')
          .eq('project_id', scopedProjectId)
          .is('deleted_at', null);
        return error ? json({ error: error.message }, 400) : json({ data });
      }
      const taskId = segments[1];
      if (segments.length === 2 && req.method === 'GET') {
        const { data, error } = await supabase
          .from('tasks')
          .select('*')
          .eq('id', taskId)
          .eq('project_id', scopedProjectId)
          .single();
        return error ? json({ error: error.message }, 404) : json({ data });
      }
      if (segments.length === 2 && req.method === 'PATCH') {
        const { data: before } = await supabase
          .from('tasks')
          .select('*')
          .eq('id', taskId)
          .eq('project_id', scopedProjectId)
          .single();
        if (!before) return json({ error: 'Task not found' }, 404);

        const body = await req.json();
        const { data, error } = await supabase
          .from('tasks')
          .update({ ...body, updated_at: new Date().toISOString() })
          .eq('id', taskId)
          .eq('project_id', scopedProjectId)
          .select()
          .single();
        if (error) return json({ error: error.message }, 400);

        await dispatchProjectWebhooks(supabase, scopedProjectId, 'task.updated', { task: data, previous: before });
        if (!before.completed && (data.completed || data.status === 'Done')) {
          await dispatchProjectWebhooks(supabase, scopedProjectId, 'task.completed', { task: data });
        }
        if (body.assignee !== undefined && body.assignee !== before.assignee) {
          await dispatchProjectWebhooks(supabase, scopedProjectId, 'task.assigned', {
            task: data,
            assignee: data.assignee,
            previous_assignee: before.assignee
          });
        }
        return json({ data });
      }
      if (segments.length === 2 && req.method === 'DELETE') {
        const { error } = await supabase
          .from('tasks')
          .update({ deleted_at: new Date().toISOString() })
          .eq('id', taskId)
          .eq('project_id', scopedProjectId);
        return error ? json({ error: error.message }, 400) : json({ deleted: true });
      }
      // --- COMMENTS API (nested under /tasks/:id/comments) ---
      if (segments.length === 3 && segments[2] === 'comments') {
        if (req.method === 'GET') {
          const { data, error } = await supabase
            .from('task_comments')
            .select('*')
            .eq('task_id', taskId)
            .order('created_at', { ascending: true });
          return error ? json({ error: error.message }, 400) : json({ data });
        }
        if (req.method === 'POST') {
          const body = await req.json();
          const { data, error } = await supabase
            .from('task_comments')
            .insert([{
              task_id: taskId,
              author: body.author || 'API Integration',
              content: body.content || ''
            }])
            .select()
            .single();
          if (error) return json({ error: error.message }, 400);
          await dispatchProjectWebhooks(supabase, scopedProjectId, 'comment.created', {
            task_id: taskId,
            comment: data
          });
          return json({ data }, 201);
        }
      }
    }

    // --- COMMENTS DELETE ---
    if (segments[0] === 'comments' && segments.length === 2 && req.method === 'DELETE') {
      const { error } = await supabase.from('task_comments').delete().eq('id', segments[1]);
      return error ? json({ error: error.message }, 400) : json({ deleted: true });
    }

    return json({ error: `Route not found: ${req.method} ${path}` }, 404);
  } catch (e: any) {
    return json({ error: e?.message || 'Internal API error' }, 500);
  }
});
