import { describe, expect, it } from 'vitest';
import { exerciseInstructions } from '../src/data/exerciseInstructions';
import { exerciseFrames, exerciseImage } from '../src/data/exerciseImages';

describe('instructions comblées (v1.417.0)', () => {
  for (const id of ['crunch', 'mountain_climbers', 'jump_rope', 'pushup_knees', 'burpees', 'high_knees', 'jumping_jacks', 'squat_jump', 'wall_sit']) {
    it(`ex_${id} a ses étapes et un conseil`, () => {
      const g = exerciseInstructions('ex_' + id);
      expect(g?.steps.length).toBeGreaterThanOrEqual(3);
      expect(g?.tip).toBeTruthy();
    });
  }
  it('goblet squat haltère et soulevé trap bar ont leurs deux poses', () => {
    for (const id of ['ex_goblet_squat_db', 'ex_trapbar_hinge']) {
      expect(exerciseImage(id)).toBe(`/exercises/${id}.jpg`);
      expect(exerciseFrames(id)).toHaveLength(2);
    }
  });
});
