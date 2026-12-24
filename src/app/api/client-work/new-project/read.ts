import "server-only";

import { listDefinitions } from "@/core/custom-fields/server";
import { assertPermission } from "@/core/permissions/server";
import type { NewProjectLists } from "@/modules/client-work/components/new-project-dialog";
import { listStagePresets } from "@/modules/settings";
import { listProjectTemplates } from "@/modules/templates";

/**
 * What New project chooses from (7.3): the stage presets, the project templates and the project's
 * custom fields, the live ones. **Read as the button is reached** (the calm Clients, owner 23 Dec 2026), never
 * with the client's page, which would read them for everyone who only looks. Whoever may create a
 * project (`projects.manage`); it says nothing of a client.
 */
export async function readNewProjectLists(): Promise<NewProjectLists> {
  await assertPermission("projects.manage");
  const [presets, templates, definitions] = await Promise.all([
    listStagePresets(),
    listProjectTemplates(),
    listDefinitions("project"),
  ]);
  return {
    presets: presets
      .filter((preset) => !preset.archived)
      .map(({ id, name, stages }) => ({ id, name, stages })),
    templates: templates
      .filter((template) => !template.archived)
      .map((template) => ({
        id: template.id,
        name: template.name,
        description: template.description,
        recurrence: template.recurrence,
        stages: template.stages,
        items: template.items,
        stageGroups: template.stageGroups,
        deliverables: template.deliverables,
        fieldDefaults: template.fieldDefaults,
      })),
    definitions: definitions.filter((definition) => definition.archivedAt === null),
  };
}
