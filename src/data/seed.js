// One-time import of routine.json into the database.

/** Convert routine.json into database records. Throws if the file is inconsistent. */
export function buildSeed(json) {
  const lbExercises = new Set();
  for (const r of json.routines) {
    for (const slot of r.exercises) {
      if ((slot.lastSession ?? []).some((s) => s.enteredUnit === 'lb')) lbExercises.add(slot.exerciseId);
    }
  }

  const exercises = json.exercises.map((e) => ({
    id: e.id,
    name: e.name,
    archived: !!e.archived,
    loadType: e.loadType ?? 'standard', // 'added_weight' = weighted pull-ups: added load only
    perSide: !!e.perSide, // unilateral: weight and reps per side, never doubled
    variationOf: e.variationOf ?? null,
    unit: lbExercises.has(e.id) ? 'lb' : 'kg', // preacher curl was logged in lb
  }));

  const ids = new Set(exercises.map((e) => e.id));
  const routines = json.routines.map((r) => {
    for (const slot of r.exercises) {
      if (!ids.has(slot.exerciseId)) throw new Error(`routine.json: ${r.id} uses unknown exercise "${slot.exerciseId}"`);
    }
    return {
      id: r.id,
      name: r.name,
      label: r.label,
      setsPerExercise: json.setsPerExercise,
      exercises: r.exercises.map((slot) => ({
        exerciseId: slot.exerciseId,
        // Ghost placeholders until real history exists. Never counted as sets.
        seedLastSession: (slot.lastSession ?? []).map((s) => ({ ...s })),
      })),
    };
  });

  for (const id of json.cycleOrder) {
    if (!routines.some((r) => r.id === id)) throw new Error(`routine.json: cycleOrder has unknown routine "${id}"`);
  }

  return { exercises, routines, cycleOrder: [...json.cycleOrder], schema: json.schema };
}

/**
 * Import routine.json only if the database has never been seeded.
 * Running it again (every app start) changes nothing, so it can never overwrite edits or history.
 * Returns true if it imported.
 */
export async function seedIfEmpty(db, json) {
  const seed = buildSeed(json); // validate before opening the transaction
  const tx = db.transaction(['exercises', 'routines', 'meta'], 'readwrite');
  const meta = tx.objectStore('meta');
  if (await meta.get('seed')) {
    await tx.done;
    return false;
  }
  for (const e of seed.exercises) tx.objectStore('exercises').put(e);
  for (const r of seed.routines) tx.objectStore('routines').put(r);
  meta.put({ key: 'cycleOrder', value: seed.cycleOrder });
  meta.put({ key: 'seed', value: { schema: seed.schema, importedAt: new Date().toISOString() } });
  await tx.done;
  return true;
}
