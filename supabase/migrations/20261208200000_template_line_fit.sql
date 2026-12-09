-- Resume Studio: each template's line-fit calibration.
-- The app estimates how many lines a bullet takes in the template's font (lib/bulletFit). When
-- the owner checks a bullet in Overleaf and says how many lines it really took, the estimate's
-- line width is bounded: at least `min` points (a bullet fit) and below `max` (one wrapped).
-- line_fit is {"min": pt, "max": pt}, either key optional, or null for no calibration.
-- Privacy: holds two numbers; errors name no text.

alter table public.resume_templates
  add column line_fit jsonb;

-- Undo compares the live row with the action's logged row as a whole. Template actions logged
-- before this column existed lack the key, so without this they would all come back as
-- 'conflict'. Null is what those rows now hold.
update public.actions
set before = case when before is not null and not before ? 'line_fit' then before || '{"line_fit": null}'::jsonb else before end,
    after = case when after is not null and not after ? 'line_fit' then after || '{"line_fit": null}'::jsonb else after end
where table_name = 'resume_templates'
  and ((before is not null and not before ? 'line_fit') or (after is not null and not after ? 'line_fit'));

-- Sets (or, with null, clears) a template's calibration and logs an action, so it has Undo.
-- Bounds are line widths in points, kept to a sane range (a bullet line is a few hundred).
-- Unchanged is a no-op with no action.
create function public.set_resume_template_line_fit(p_id uuid, p_line_fit jsonb, p_tool text default 'manual')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_before public.resume_templates;
  v_row public.resume_templates;
  v_action uuid;
  v_key text;
begin
  if p_line_fit is not null then
    if jsonb_typeof(p_line_fit) <> 'object' then
      return jsonb_build_object('status', 'invalid', 'detail', 'Line fit must be an object.');
    end if;
    for v_key in select jsonb_object_keys(p_line_fit) loop
      -- Nested, because SQL doesn't promise to test `or`'s arms in order: only cast a number.
      if v_key not in ('min', 'max') or jsonb_typeof(p_line_fit->v_key) <> 'number' then
        return jsonb_build_object('status', 'invalid', 'detail', 'Line fit takes min and max, each 50 to 2000 points.');
      end if;
      if (p_line_fit->>v_key)::numeric not between 50 and 2000 then
        return jsonb_build_object('status', 'invalid', 'detail', 'Line fit takes min and max, each 50 to 2000 points.');
      end if;
    end loop;
    if p_line_fit ? 'min' and p_line_fit ? 'max' and (p_line_fit->>'min')::numeric >= (p_line_fit->>'max')::numeric then
      return jsonb_build_object('status', 'invalid', 'detail', 'Line fit''s min must be below its max.');
    end if;
    if p_line_fit = '{}'::jsonb then
      p_line_fit := null;
    end if;
  end if;

  select * into v_before from public.resume_templates where id = p_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_before.line_fit is not distinct from p_line_fit then
    return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_before), 'action_id', null);
  end if;

  update public.resume_templates
  set line_fit = p_line_fit, updated_at = now()
  where id = p_id
  returning * into v_row;

  insert into public.actions (tool, table_name, row_id, before, after)
  values (p_tool, 'resume_templates', p_id, to_jsonb(v_before), to_jsonb(v_row))
  returning id into v_action;

  return jsonb_build_object('status', 'saved', 'row', to_jsonb(v_row), 'action_id', v_action);
end;
$$;

revoke execute on function public.set_resume_template_line_fit(uuid, jsonb, text) from public, anon;
grant execute on function public.set_resume_template_line_fit(uuid, jsonb, text) to authenticated;
