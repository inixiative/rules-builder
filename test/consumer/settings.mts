import { engineGlobals } from '@inixiative/globals';
import { useRuleBuilder } from '@inixiative/rules-builder';
import { usePermissionBuilder } from '@inixiative/rules-builder/permissions';

engineGlobals.set('rulesBuilder.filter.fuzzy', false);
engineGlobals.set('permissions.idField', 'uuid');
useRuleBuilder satisfies unknown;
usePermissionBuilder satisfies unknown;
