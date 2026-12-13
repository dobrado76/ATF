import { useEffect, useState } from 'react';
import { employeeLabel, formerEmployeeLabel } from '@mmg/domain/workforce/labels';
import { hasMmg } from '../mmg/api';

export type AssigneePerson = {
  id: string;
  name?: string;
  title?: string;
  positionId?: string;
  status?: string;
};

export type AssigneePosition = { id: string; title?: string };

export function assigneeLabel(
  value: string,
  people: readonly AssigneePerson[],
  positions: readonly AssigneePosition[] = [],
): string {
  const id = value.trim();
  if (!id) return '';
  const person = people.find((item) => item.id === id);
  if (!person) return formerEmployeeLabel(id);
  const positionTitle = positions.find((item) => item.id === person.positionId)?.title;
  return employeeLabel(person, positionTitle);
}

export function useAssigneeDirectory(enabled = true): {
  people: AssigneePerson[];
  positions: AssigneePosition[];
  label: (value: string) => string;
} {
  const [people, setPeople] = useState<AssigneePerson[]>([]);
  const [positions, setPositions] = useState<AssigneePosition[]>([]);

  useEffect(() => {
    if (!enabled || !hasMmg()) return;
    let cancelled = false;
    void window.mmg.workforce.snapshot()
      .then((result) => {
        if (cancelled || !result.ok) return;
        const snapshot = (result.desk as {
          snapshot?: { employees?: AssigneePerson[]; positions?: AssigneePosition[] };
        }).snapshot;
        setPeople(snapshot?.employees ?? []);
        setPositions(snapshot?.positions ?? []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return {
    people,
    positions,
    label: (value: string) => assigneeLabel(value, people, positions),
  };
}
