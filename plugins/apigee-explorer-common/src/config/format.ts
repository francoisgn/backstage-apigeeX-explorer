import { ConfigIssue } from './types';

/**
 * One log line for an issue: the exact key, then what is wrong.
 *
 * @public
 */
export function formatConfigIssue(issue: ConfigIssue): string {
  return `${issue.path}: ${issue.message}`;
}
