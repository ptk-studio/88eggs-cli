#!/usr/bin/env node
import { Command } from "commander";
import { cliVersion } from "./lib/version.js";
import { login } from "./commands/login.js";
import { logout } from "./commands/logout.js";
import { whoami } from "./commands/whoami.js";
import {
  createProject,
  deleteProject,
  listProjects,
  showProject,
  updateProject,
} from "./commands/projects.js";
import {
  listAssets,
  moveAsset,
  showAsset,
  uploadAsset,
  archiveAsset,
} from "./commands/assets.js";
import { listTasks, showTask, startTask } from "./commands/tasks.js";
import { listTaskRuns, taskRunStatus } from "./commands/task-runs.js";
import {
  listPipelines,
  listPipelineRuns,
  pipelineRunStatus,
  retryPipelineRun,
  reviewPipelineRun,
  showPipeline,
  updateStep,
  startPipelineRun,
  archivePipeline,
  clonePipeline,
  publishPipeline,
  restorePipeline,
} from "./commands/pipelines.js";
import { listEventTypes, listEvents, showEvent } from "./commands/events.js";
import {
  installApp,
  listAppCatalog,
  listAppPages,
  listInstalledApps,
  showApp,
  uninstallApp,
  createAppPage,
  showAppPage,
  updateAppPage,
  showPublicPage,
  feedbackKey,
  mailKey,
} from "./commands/apps.js";
import { deleteFeedback, listFeedback, setFeedbackStatus } from "./commands/feedback.js";
import { addSocialPost, editSocialPost, listSocialPosts, markSocialPostPosted, scoreSocialPost } from "./commands/social-posts.js";
import {
  addRow,
  createDataTable,
  deleteRow,
  listDataTables,
  listRows,
  publishDataTable,
  showDataTable,
  showRow,
  updateDataTable,
  updateRow,
  deleteDataTable,
} from "./commands/data-tables.js";
import {
  acceptInvitation,
  createTeam,
  declineInvitation,
  deleteTeam,
  inviteToTeam,
  listTeamInvitations,
  listTeamMembers,
  listTeams,
  removeTeamMember,
  revokeTeamInvitation,
  showTeam,
  updateTeam,
} from "./commands/teams.js";
import {
  createNote,
  listNotes,
  showNote,
  showNoteByPath,
  updateNote,
} from "./commands/notes.js";
import {
  createSchedule,
  deleteSchedule,
  listSchedules,
  listBlockedSchedules,
  showSchedule,
  updateSchedule,
} from "./commands/schedules.js";
import {
  listPipelineSetRuns,
  listPipelineSets,
  showPipelineSet,
  showPipelineSetRun,
  validatePipelineSet,
} from "./commands/pipeline-sets.js";
import { cloneTemplate, listTemplates, showTemplate } from "./commands/templates.js";
import { listModels } from "./commands/models.js";
import { showProfile, updateProfile } from "./commands/profile.js";
import { listMessages, readMessage } from "./commands/messages.js";
import { connectionsHealth } from "./commands/connections.js";
import { listTaskInputs, saveTaskInputs, showTaskInput } from "./commands/task-inputs.js";
import {
  createPartnerProfile,
  listPartnerProfiles,
  listPartnerProfileTasks,
  listPartnerTasks,
  showPartner,
  showPartnerProfile,
} from "./commands/partners.js";

const program = new Command();

program.name("88eggs").description("CLI for 88eggs").version(cliVersion);

program
  .command("login")
  .description("Sign in with your 88eggs username (or email) and password")
  .option("-u, --username <username>", "username or email (prompted if omitted)")
  .option("--password-stdin", "read the password from stdin (needs --username)")
  .action(login);

program
  .command("logout")
  .description("Sign out and remove stored credentials")
  .action(logout);

program
  .command("whoami")
  .description("Show the currently signed-in account")
  .action(whoami);

const projects = program.command("projects").description("Manage 88eggs projects");

projects
  .command("list")
  .description("List your projects")
  .option("--scope <scope>", "mine, shared, or all", "all")
  .action((options: { scope: "mine" | "shared" | "all" }) => listProjects(options));

projects
  .command("show <projectId>")
  .description("Show a project's detail + your permissions")
  .allowUnknownOption()
  .action((projectId: string) => showProject(projectId));

projects
  .command("create <name>")
  .description("Create a project")
  .option("--description <text>", "a description")
  .option("--team <teamId>", "share it with a team (defaults to a personal project)")
  .action((name: string, options: { description?: string; team?: string }) =>
    createProject(name, options),
  );

projects
  .command("update <projectId>")
  .description("Update a project's name/description/team")
  .allowUnknownOption()
  .option("--name <name>", "new name")
  .option("--description <text>", "new description")
  .option("--team <teamId>", "move to a team (owner only)")
  .action((projectId: string, options: { name?: string; description?: string; team?: string }) =>
    updateProject(projectId, options),
  );

projects
  .command("delete <projectId>")
  .description("Delete a project (fails with 409 if it still has assets)")
  .allowUnknownOption()
  .action((projectId: string) => deleteProject(projectId));

const assets = program.command("assets").description("Browse and manage assets");

assets
  .command("upload <file>")
  .description("Upload an image (png/jpg/webp, max 10 MB), a video (mp4/mov, max 200 MB) or a document: PDF, EPUB or ZIP (max 100 MB) to a project's assets")
  .requiredOption("--project <projectId>", "the project to upload into")
  .option("--name <name>", "the asset's name (default: the file name)")
  .action((file, options) => uploadAsset(file, options));

assets
  .command("archive <assetId>")
  .description("Archive an asset (hidden from lists; --restore brings it back)")
  .option("--restore", "restore an archived asset")
  .action((assetId, options) => archiveAsset(assetId, options));

assets
  .command("list")
  .description("List a project's assets")
  .requiredOption("--project <projectId>", "project to list assets from")
  .option("--name <name>", "filter by (partial, case-insensitive) asset name")
  .option("--type <type>", "filter by type: image, video, or audio")
  .option("--page <page>", "page number")
  .option("--limit <limit>", "page size")
  .action(
    (options: {
      project: string;
      name?: string;
      type?: string;
      page?: string;
      limit?: string;
    }) => listAssets(options),
  );

// .allowUnknownOption() on every command below whose only argument is a
// bare id (no real options of its own to typo-check): ids are
// nanoid-generated (see 88eggs-backend's `nanoid()`), whose alphabet
// includes `-`, so an id can start with a dash. Commander otherwise
// parses a leading-dash positional as an unrecognized option and errors
// out -- intermittent (~1.5% of ids) and impossible for a caller to work
// around, so this isn't optional polish.
assets
  .command("show <assetId>")
  .description("Show one asset, including a signed URL")
  .allowUnknownOption()
  .action((assetId: string) => showAsset(assetId));

assets
  .command("move <assetId> <projectId>")
  .description("Move an asset to a different project")
  .allowUnknownOption()
  .action((assetId: string, projectId: string) => moveAsset(assetId, projectId));

const socialPosts = program
  .command("social-posts")
  .description("The Social Posts app's queue (no review command: the owner reviews in app.88eggs.com)");
socialPosts.command("list <appId>").description("List posts").option("--view <view>", "today | review | all", "all")
  .option("--reveal-scores", "show the manager's scores even for an A/B pair the owner hasn't picked from yet (the web page never does)")
  .action(listSocialPosts);
socialPosts.command("add <appId>").description("Add a draft post")
  .requiredOption("--account <account>", "e.g. x:@PTKStudio88").requiredOption("--text <text>", "the post text (≤ 280)")
  .option("--link <url>", "an https link").option("--image <assetId>", "an image asset").option("--alt <text>", "the image's alt text")
  .option("--at <iso>", "planned time, ISO with offset")
  .option("--ab-group <id>", "an A/B pair id (both versions share it)").option("--variant <A|B>", "which version of the pair")
  .action(addSocialPost);
socialPosts.command("edit <appId> <postId>").description("Edit a post (an OK'd post goes back to pending)")
  .option("--text <text>").option("--link <url>").option("--image <assetId>").option("--alt <text>").option("--at <iso>").action(editSocialPost);
socialPosts.command("score <appId> <postId>").description("The manager's score and verdict")
  .requiredOption("--score <0-5>").requiredOption("--verdict <PASS|FIX|FAIL>").option("--note <text>").action(scoreSocialPost);
socialPosts.command("posted <appId> <postId> <postUrl>").description("Record the X post's URL after a person posted it").action(markSocialPostPosted);

const tasks = program
  .command("tasks")
  .description("Browse the task catalog and start task runs");

tasks
  .command("list")
  .description("List the task catalog")
  .action(() => listTasks());

tasks
  .command("show <slug>")
  .description("Show one task's detail + parameter spec, published flag, external effect, price and outputs")
  .option("--json", "print the task object the API returns")
  .allowUnknownOption()
  .action((slug: string, options: { json?: boolean }) => showTask(slug, options));

tasks
  .command("start <slug>")
  .description("Start a task run (unset parameters fall back to the task's own defaults)")
  .option("--project <projectId>", "defaults to your oldest project if omitted")
  .option("--name <name>", 'a label for the task run (default: "<task name> <random word>")')
  .option(
    "--param <keyValue>",
    'a "key=value" parameter override, repeatable',
    (value: string, previous: string[]) => [...previous, value],
    [] as string[],
  )
  .action(
    (slug: string, options: { project?: string; name?: string; param: string[] }) =>
      startTask(slug, options),
  );

const taskRuns = program.command("task-runs").description("Check on task runs");

taskRuns
  .command("list")
  .description("List task runs (every accessible project, or one with --project)")
  .option("--project <projectId>", "limit to one project")
  .option("--page <page>", "page number")
  .option("--limit <limit>", "page size (the server caps it at 100)")
  .option("--since <iso>", "only runs created at or after this time")
  .option("--until <iso>", "only runs created before this time")
  .option("--all", "walk every page until the total is reached")
  .option("--json", "print the rows as JSON, with task_slug, pipeline, step key, error and input_models (model inputs only)")
  .action((options: { project?: string; page?: string; limit?: string; since?: string; until?: string; all?: boolean; json?: boolean }) =>
    listTaskRuns(options),
  );

taskRuns
  .command("status <taskRunId>")
  .description("One task run's status (for polling)")
  .allowUnknownOption()
  .action((taskRunId: string) => taskRunStatus(taskRunId));

const pipelines = program
  .command("pipelines")
  .description("Browse the pipeline catalog and start pipeline runs");

pipelines
  .command("list")
  .description("List the pipeline catalog (every accessible project, or one with --project)")
  .option("--project <projectId>", "limit to one project")
  .option("--page <page>", "page number")
  .option("--limit <limit>", "page size")
  .option("--all", "walk every page until the total is reached")
  .option("--json", "print the rows as JSON")
  .action((options: { project?: string; page?: string; limit?: string; all?: boolean; json?: boolean }) => listPipelines(options));

pipelines
  .command("show <slug>")
  .description("Show one pipeline's detail, parameter spec and each step's model pin")
  .allowUnknownOption()
  .option("--project <projectId>", "needed when the slug is in more than one project; also finds Builders/Offers pipelines")
  .option("--json", "print only the steps: [{key, type, task, model, model_default}] (with --inputs: [{key, type, task, inputs}])")
  .option("--inputs", "print each step's inputs (secret-looking values masked)")
  .option("--step <key>", "with --inputs: only this step")
  .option("--full", "with --inputs: print every value whole (the default cuts text at 200 characters; --json is always whole)")
  .action(
    (slug: string, options: { project?: string; json?: boolean; inputs?: boolean; step?: string; full?: boolean }) =>
      showPipeline(slug, options),
  );

pipelines
  .command("update-step <slug>")
  .description("Change one step's model pin and/or set its inputs (--set name=value, repeatable)")
  .option("--project <projectId>", "needed when the slug is in more than one project")
  .requiredOption("--step <key>", "the step key (see `pipelines show`)")
  .option("--model <model>", "the model id to pin")
  .option("--set <nameValue>", "set an existing input of the step: name=value (split on the first =; repeatable)", (v: string, prev: string[] = []) => [...prev, v])
  .option("--dry-run", "print the before/after of the step and write nothing")
  .option("--allow-marker", "let a --set value contain a \"... (+N chars)\" cut marker (refused by default)")
  .action((slug: string, options: { step: string; model?: string; set?: string[]; dryRun?: boolean; allowMarker?: boolean; project?: string }) => updateStep(slug, options));

pipelines
  .command("start <slug>")
  .description("Start a pipeline run (unset parameters fall back to the pipeline's own defaults)")
  .option("--project <projectId>", "defaults to your oldest project if omitted")
  .option("--name <name>", "a label for the pipeline run")
  .option(
    "--param <keyValue>",
    'a "key=value" parameter override, repeatable',
    (value: string, previous: string[]) => [...previous, value],
    [] as string[],
  )
  .action(
    (slug: string, options: { project?: string; name?: string; param: string[] }) =>
      startPipelineRun(slug, options),
  );

pipelines
  .command("clone <slug>")
  .description('Duplicate a pipeline within its own project ("<name> (Copy)")')
  .allowUnknownOption()
  .option("--project <projectId>", "needed when the slug is in more than one project")
  .action((slug: string, options: { project?: string }) => clonePipeline(slug, options));

pipelines
  .command("publish <slug>")
  .description("Publish a pipeline to the global Templates catalog")
  .allowUnknownOption()
  .option("--name <name>", "template name (defaults to the pipeline's)")
  .option("--description <text>", "template description")
  .option("--project <projectId>", "needed when the slug is in more than one project")
  .action((slug: string, options: { name?: string; description?: string; project?: string }) =>
    publishPipeline(slug, options),
  );

pipelines
  .command("archive <slug>")
  .description("Archive a pipeline (retire it from the active catalog)")
  .allowUnknownOption()
  .option("--project <projectId>", "needed when the slug is in more than one project")
  .action((slug: string, options: { project?: string }) => archivePipeline(slug, options));

pipelines
  .command("restore <slug>")
  .description("Restore an archived pipeline to active")
  .allowUnknownOption()
  .option("--project <projectId>", "needed when the slug is in more than one project")
  .action((slug: string, options: { project?: string }) => restorePipeline(slug, options));

const pipelineRuns = program
  .command("pipeline-runs")
  .description("Check on pipeline runs and work their review gates");

pipelineRuns
  .command("list")
  .description("List pipeline runs (every accessible project, or one with --project)")
  .option("--project <projectId>", "limit to one project")
  .option("--page <page>", "page number")
  .option("--limit <limit>", "page size")
  .action((options: { project?: string; page?: string; limit?: string }) =>
    listPipelineRuns(options),
  );

pipelineRuns
  .command("status <pipelineRunId>")
  .description("One pipeline run's full state: status, steps, review gates")
  .allowUnknownOption()
  .action((pipelineRunId: string) => pipelineRunStatus(pipelineRunId));

pipelineRuns
  .command("review <pipelineRunId>")
  .description("Approve or reject the current review step")
  .option("--approve", "approve the gate (optionally with edited --field values)")
  .option("--reject", "reject (re-rolls the step under review)")
  .option(
    "--field <keyValue>",
    'a "key=value" gate-field override on approval, repeatable',
    (value: string, previous: string[]) => [...previous, value],
    [] as string[],
  )
  .allowUnknownOption()
  .action(
    (pipelineRunId: string, options: { approve?: boolean; reject?: boolean; field: string[] }) =>
      reviewPipelineRun(pipelineRunId, options),
  );

pipelineRuns
  .command("retry <pipelineRunId>")
  .description("Resume a failed pipeline run from its failed step")
  .allowUnknownOption()
  .action((pipelineRunId: string) => retryPipelineRun(pipelineRunId));

const events = program
  .command("events")
  .description("Browse the activity log (tasks/assets/apps/workers)");

events
  .command("types")
  .description("List the known event types (the live catalog)")
  .action(() => listEventTypes());

events
  .command("list")
  .description("List events (every accessible project, or one with --project)")
  .option("--project <projectId>", "limit to one project")
  .option("--type <eventTypeKey>", "filter to one event type (see `events types`)")
  .option("--page <page>", "page number")
  .option("--limit <limit>", "page size")
  .action(
    (options: { project?: string; type?: string; page?: string; limit?: string }) =>
      listEvents(options),
  );

events
  .command("show <eventId>")
  .description("Show one event's detail")
  .allowUnknownOption()
  .action((eventId: string) => showEvent(eventId));

const feedback = program
  .command("feedback")
  .description("Read and triage a project's Feedback inbox");

feedback
  .command("list")
  .description("List feedback, newest first (spam hidden unless --status spam or all)")
  .requiredOption("--project <projectId>", "the project")
  .option("--app <appId>", "one Feedback app only")
  .option("--kind <kind>", "bug, idea, praise, question or other")
  .option("--status <status>", "new, triaged, planned, done, wont_do, spam, or all")
  .option("--source <source>", "web, form, api, or import:<channel>")
  .option("--search <text>", "messages containing this text")
  .option("--since <when>", "e.g. 7d, 24h, or a date")
  .option("--limit <n>", "up to 200 (default 50)")
  .option("--json", "print the raw JSON")
  .action(listFeedback);

feedback
  .command("status <id> <status>")
  .description("Set a feedback item's status")
  .action(setFeedbackStatus);

feedback
  .command("delete <id>")
  .description("Delete a feedback item (permanent)")
  .action(deleteFeedback);

const apps = program
  .command("apps")
  .description("Browse the app catalog and manage a project's installed apps");

apps
  .command("feedback-key <appId>")
  .description("Issue or rotate an installed Feedback app's public key, and set its allowed web origins")
  .option("--rotate", "replace the key (the old one stops working at once)")
  .option("--origin <origin...>", "a web origin allowed to post, e.g. https://ptk-studio.com (repeatable)")
  .action(feedbackKey);

apps
  .command("mail-key <appId>")
  .description("Set up an installed Mailing List app (project owner): its public form key, allowed https origins and consent words")
  .option("--rotate", "replace the key (the old one stops working at once)")
  .option("--origin <origin...>", "an https origin whose form may post, e.g. https://nurseisangel.com (repeatable)")
  .option("--consent <text...>", "the consent words the form shows next to the unticked box (repeatable; replaces the current set)")
  .action(mailKey);

apps
  .command("catalog")
  .description("List the installable app catalog (the App Store)")
  .action(() => listAppCatalog());

apps
  .command("list")
  .description("List a project's installed apps")
  .requiredOption("--project <projectId>", "project to list installed apps from")
  .action((options: { project: string }) => listInstalledApps(options));

apps
  .command("install <slug>")
  .description("Install a catalog app into a project (by its catalog slug)")
  .requiredOption("--project <projectId>", "project to install into")
  .option("--name <name>", "override the installed app's name (defaults to the listing's)")
  .action((slug: string, options: { project: string; name?: string }) =>
    installApp(slug, options),
  );

apps
  .command("show <appId>")
  .description("Show one installed app")
  .allowUnknownOption()
  .action((appId: string) => showApp(appId));

apps
  .command("uninstall <appId>")
  .description("Uninstall (archive) an installed app; its pages are kept")
  .allowUnknownOption()
  .action((appId: string) => uninstallApp(appId));

apps
  .command("pages <appId>")
  .description("List an installed app's pages")
  .option("--archived", "include archived pages")
  .allowUnknownOption()
  .action((appId: string, options: { archived?: boolean }) =>
    listAppPages(appId, options),
  );

const appPage = apps.command("page").description("Manage one of an app's pages");

appPage
  .command("create <appId>")
  .description("Create a page (slug derived from title if omitted)")
  .allowUnknownOption()
  .requiredOption("--title <title>", "page title")
  .option("--slug <slug>", "custom slug")
  .action((appId: string, options: { title?: string; slug?: string }) =>
    createAppPage(appId, options),
  );

appPage
  .command("show <appId> <pageId>")
  .description("Show one page's detail")
  .allowUnknownOption()
  .action((appId: string, pageId: string) => showAppPage(appId, pageId));

appPage
  .command("update <appId> <pageId>")
  .description("Update a page's title/slug, or archive/restore it")
  .allowUnknownOption()
  .option("--title <title>", "new title")
  .option("--slug <slug>", "new slug")
  .option("--archive", "archive the page")
  .option("--restore", "restore an archived page")
  .action(
    (
      appId: string,
      pageId: string,
      options: { title?: string; slug?: string; archive?: boolean; restore?: boolean },
    ) => updateAppPage(appId, pageId, options),
  );

apps
  .command("public-page <slug>")
  .description("Show a public page's metadata by slug")
  .allowUnknownOption()
  .action((slug: string) => showPublicPage(slug));

const dataTables = program
  .command("data-tables")
  .description("Create and manage a project's data tables and their rows");

dataTables
  .command("list")
  .description("List data tables (all accessible projects, or one with --project)")
  .option("--project <projectId>", "scope to one project")
  .option("--archived", "list archived tables instead of active")
  .action((options: { project?: string; archived?: boolean }) => listDataTables(options));

dataTables
  .command("show <tableId>")
  .description("Show one table's schema (columns)")
  .allowUnknownOption()
  .action((tableId: string) => showDataTable(tableId));

dataTables
  .command("create <name>")
  .description("Create a data table (built-in Id + status columns are always added)")
  .option("--project <projectId>", "defaults to your oldest project if omitted")
  .option(
    "--column <spec>",
    'a column as "key:type[:label]" (type: text|textarea|number|boolean|asset), repeatable',
    (value: string, previous: string[]) => [...previous, value],
    [] as string[],
  )
  .action((name: string, options: { project?: string; column: string[] }) =>
    createDataTable(name, options),
  );

dataTables
  .command("update <tableId>")
  .description("Rename a table, replace its columns, set status options, or archive/restore")
  .allowUnknownOption()
  .option("--name <name>", "new table name")
  .option(
    "--column <spec>",
    'replace the columns; "key:type[:label]", repeatable',
    (value: string, previous: string[]) => [...previous, value],
    [] as string[],
  )
  .option(
    "--status-option <value>",
    "an allowed status value for the row editor, repeatable",
    (value: string, previous: string[]) => [...previous, value],
    [] as string[],
  )
  .option("--archive", "archive the table (hidden from default listings)")
  .option("--restore", "restore an archived table to active")
  .action(
    (
      tableId: string,
      options: {
        name?: string;
        column: string[];
        statusOption: string[];
        archive?: boolean;
        restore?: boolean;
      },
    ) => updateDataTable(tableId, options),
  );

dataTables
  .command("publish <tableId>")
  .description("Publish the table's schema to the Templates catalog (rows are not shared)")
  .allowUnknownOption()
  .option("--name <name>", "template name (defaults to the table's name)")
  .action((tableId: string, options: { name?: string }) => publishDataTable(tableId, options));

dataTables
  .command("delete <tableId>")
  .description("Delete a data table (its rows cascade)")
  .allowUnknownOption()
  .action((tableId: string) => deleteDataTable(tableId));

const rows = dataTables.command("rows").description("List and manage a table's rows");

rows
  .command("list <tableId>")
  .description("List rows (newest first), optionally filtered by one column")
  .allowUnknownOption()
  .option("--column <key>", "column to filter on (declared data column keys are mapped to _data.<key>; use status for the status column)")
  .option("--value <value>", "value to match (empty string matches no-status rows)")
  .option("--page <page>", "page number")
  .option("--limit <limit>", "page size")
  .action(
    (
      tableId: string,
      options: { column?: string; value?: string; page?: string; limit?: string },
    ) => listRows(tableId, options),
  );

rows
  .command("show <tableId> <rowId>")
  .description("Show one row's cells")
  .allowUnknownOption()
  .action((tableId: string, rowId: string) => showRow(tableId, rowId));

rows
  .command("add <tableId>")
  .description("Insert a row")
  .allowUnknownOption()
  .option(
    "--cell <keyValue>",
    'a "key=value" cell, repeatable; a declared column key is stored as _data.<key>',
    (value: string, previous: string[]) => [...previous, value],
    [] as string[],
  )
  .option("--status <status>", "the row's status (a first-class column, not a --cell)")
  .action((tableId: string, options: { cell: string[]; status?: string }) =>
    addRow(tableId, options),
  );

rows
  .command("update <tableId> <rowId>")
  .description("Merge-update a row's cells (omitted cells are left alone)")
  .allowUnknownOption()
  .option(
    "--cell <keyValue>",
    'a "key=value" cell, repeatable; a declared column key is stored as _data.<key>',
    (value: string, previous: string[]) => [...previous, value],
    [] as string[],
  )
  .option("--status <status>", "set the row's status (empty string clears it)")
  .action((tableId: string, rowId: string, options: { cell: string[]; status?: string }) =>
    updateRow(tableId, rowId, options),
  );

rows
  .command("delete <tableId> <rowId>")
  .description("Delete one row")
  .allowUnknownOption()
  .action((tableId: string, rowId: string) => deleteRow(tableId, rowId));

const notes = program
  .command("notes")
  .description("Create and manage a project's markdown notes (a per-project wiki)");

notes
  .command("list")
  .description("List a project's notes (a flat list, or one level of the tree)")
  .requiredOption("--project <projectId>", "project to list notes from")
  .option("--parent <path>", "list the direct children of this note path")
  .option("--roots", "list only top-level notes (no parent)")
  .option("--archived", "list archived notes instead of active")
  .option("--all", "list both active and archived")
  .option("--q <query>", "search name/path")
  .option("--page <page>", "page number")
  .option("--limit <limit>", "page size")
  .action(
    (options: {
      project: string;
      parent?: string;
      roots?: boolean;
      archived?: boolean;
      all?: boolean;
      q?: string;
      page?: string;
      limit?: string;
    }) => listNotes(options),
  );

notes
  .command("show <noteId>")
  .description("Show one note (metadata + full markdown content)")
  .allowUnknownOption()
  .action((noteId: string) => showNote(noteId));

notes
  .command("by-path")
  .description("Show one note resolved by its path slug")
  .requiredOption("--project <projectId>", "the note's project")
  .requiredOption("--path <path>", "the note's path slug")
  .action((options: { project: string; path: string }) => showNoteByPath(options));

notes
  .command("create <name>")
  .description("Create a note (path is a unique slug: letters, digits, ., - and _; e.g. README.md)")
  .requiredOption("--project <projectId>", "project to create the note in")
  .requiredOption("--path <path>", "the note's unique slug (^[a-zA-Z0-9._-]+$)")
  .option("--content <markdown>", "the note body (markdown)")
  .option("--content-file <file>", "read the note body from a markdown file")
  .option("--parent <path>", "nest under this parent note's path (omit for top-level)")
  .action(
    (
      name: string,
      options: {
        project: string;
        path: string;
        content?: string;
        contentFile?: string;
        parent?: string;
      },
    ) => createNote(name, options),
  );

notes
  .command("update <noteId>")
  .description("Edit a note's name/path/content/parent, or archive/restore it")
  .allowUnknownOption()
  .option("--name <name>", "new display name")
  .option("--path <path>", "new path slug (children re-link automatically)")
  .option("--content <markdown>", "replace the body (markdown)")
  .option("--content-file <file>", "replace the body from a markdown file")
  .option("--parent <path>", "re-home under this parent note's path")
  .option("--top-level", "move the note to the top level (no parent)")
  .option("--archive", "archive the note (cascades to its descendants)")
  .option("--restore", "restore an archived note")
  .action(
    (
      noteId: string,
      options: {
        name?: string;
        path?: string;
        content?: string;
        contentFile?: string;
        parent?: string;
        topLevel?: boolean;
        archive?: boolean;
        restore?: boolean;
      },
    ) => updateNote(noteId, options),
  );

const teams = program.command("teams").description("Manage teams, members, and invitations");

teams.command("list").description("List teams you belong to").action(() => listTeams());
teams
  .command("show <teamId>")
  .description("Team detail + members")
  .allowUnknownOption()
  .action((teamId: string) => showTeam(teamId));
teams
  .command("create <name>")
  .description("Create a team (you become owner)")
  .action((name: string) => createTeam(name));
teams
  .command("update <teamId>")
  .description("Rename a team")
  .allowUnknownOption()
  .requiredOption("--name <name>", "new name")
  .action((teamId: string, options: { name?: string }) => updateTeam(teamId, options));
teams
  .command("delete <teamId>")
  .description("Delete a team")
  .allowUnknownOption()
  .action((teamId: string) => deleteTeam(teamId));
teams
  .command("members <teamId>")
  .description("List a team's members")
  .allowUnknownOption()
  .action((teamId: string) => listTeamMembers(teamId));
teams
  .command("remove-member <teamId> <userId>")
  .description("Remove a member (or leave the team)")
  .allowUnknownOption()
  .action((teamId: string, userId: string) => removeTeamMember(teamId, userId));
teams
  .command("invitations <teamId>")
  .description("List a team's pending invitations")
  .allowUnknownOption()
  .action((teamId: string) => listTeamInvitations(teamId));
teams
  .command("invite <teamId> <email>")
  .description("Invite someone by email")
  .allowUnknownOption()
  .action((teamId: string, email: string) => inviteToTeam(teamId, email));
teams
  .command("revoke-invitation <teamId> <invitationId>")
  .description("Revoke a pending invitation")
  .allowUnknownOption()
  .action((teamId: string, invitationId: string) => revokeTeamInvitation(teamId, invitationId));

const invitations = program
  .command("invitations")
  .description("Accept or decline invitations sent to you");
invitations
  .command("accept <invitationId>")
  .description("Accept an invitation")
  .allowUnknownOption()
  .action((invitationId: string) => acceptInvitation(invitationId));
invitations
  .command("decline <invitationId>")
  .description("Decline an invitation")
  .allowUnknownOption()
  .action((invitationId: string) => declineInvitation(invitationId));

const connections = program
  .command("connections")
  .description("Connected accounts (YouTube, Instagram, X, Printify, …)");
connections
  .command("health")
  .description("Connections that need reconnecting or expire soon (88eggs-backend#331); every project, or one")
  .option("--project <projectId>", "one project only")
  .option("--all", "list every connection with its health, not only the problems")
  .option("--json", "print the raw JSON")
  .action((options: { project?: string; all?: boolean; json?: boolean }) => connectionsHealth(options));

const schedules = program
  .command("schedules")
  .description("Manage recurring pipeline schedules");
schedules
  .command("blocked")
  .description("Schedules that aren't running for lack of credits, a provider's funds or a dead connection (paused first) (#327, #331)")
  .option("--project <projectId>", "one project only")
  .option("--json", "print the raw JSON")
  .action((options: { project?: string; json?: boolean }) => listBlockedSchedules(options));
schedules
  .command("list")
  .description("List schedules (all accessible projects, or one with --project)")
  .option("--project <projectId>", "scope to one project")
  .option("--page <page>", "page number")
  .option("--limit <limit>", "page size")
  .action((options: { project?: string; page?: string; limit?: string }) =>
    listSchedules(options),
  );
schedules
  .command("show <scheduleId>")
  .description("Show a schedule's detail")
  .allowUnknownOption()
  .action((scheduleId: string) => showSchedule(scheduleId));
schedules
  .command("create")
  .description("Create a recurring schedule for a pipeline definition, or for an active Pipeline Set (--set)")
  .option("--definition <slug>", "the pipeline definition to run")
  .option("--set <slug>", "an ACTIVE pipeline set to run instead (give exactly one of --definition and --set)")
  .requiredOption("--cron <expr>", "a cron expression")
  .requiredOption("--name <name>", "a name for the schedule")
  .option("--timezone <tz>", "IANA timezone (default UTC)")
  .option("--project <projectId>", "defaults to your oldest project if omitted")
  .option("--disabled", "create it disabled")
  .option(
    "--param <keyValue>",
    'a "key=value" pipeline input, repeatable',
    (value: string, previous: string[]) => [...previous, value],
    [] as string[],
  )
  .action(
    (options: {
      definition?: string;
      set?: string;
      cron?: string;
      name?: string;
      timezone?: string;
      project?: string;
      disabled?: boolean;
      param: string[];
    }) => createSchedule(options),
  );
schedules
  .command("update <scheduleId>")
  .description("Edit a schedule's name/cron/timezone/inputs, or enable/disable it")
  .allowUnknownOption()
  .option("--name <name>", "new name")
  .option("--cron <expr>", "new cron expression")
  .option("--timezone <tz>", "new timezone")
  .option("--enable", "enable the schedule")
  .option("--disable", "disable the schedule")
  .option(
    "--param <keyValue>",
    'replace the inputs; "key=value", repeatable',
    (value: string, previous: string[]) => [...previous, value],
    [] as string[],
  )
  .action(
    (
      scheduleId: string,
      options: {
        name?: string;
        cron?: string;
        timezone?: string;
        enable?: boolean;
        disable?: boolean;
        param: string[];
      },
    ) => updateSchedule(scheduleId, options),
  );
schedules
  .command("delete <scheduleId>")
  .description("Delete a schedule (past pipelines unaffected)")
  .allowUnknownOption()
  .action((scheduleId: string) => deleteSchedule(scheduleId));

const pipelineSets = program
  .command("pipeline-sets")
  .description("Read Pipeline Sets (read-only; starting, editing and publishing are done in the app)");
pipelineSets
  .command("list")
  .description("List the pipeline sets of your projects")
  .option("--project <projectId>", "only this project")
  .option("--status <status>", "draft | active | archived (archived are hidden unless asked for)")
  .option("--query <text>", "search the name and description")
  .option("--json", "print JSON")
  .action((options: { project?: string; status?: string; query?: string; json?: boolean }) => listPipelineSets(options));
pipelineSets
  .command("show <idOrSlug>")
  .description("Show a set: steps, inputs, ceiling, estimated cost and whether it validates")
  .option("--project <projectId>", "needed when the slug is in more than one project")
  .option("--published", "instead: the model each step of the published snapshot runs (with --json: rows; model values only)")
  .option("--json", "print JSON")
  .action((ref: string, options: { project?: string; json?: boolean; published?: boolean }) => showPipelineSet(ref, options));
pipelineSets
  .command("validate <idOrSlug>")
  .description("Check that a set validates now (exit code 1 when it does not)")
  .option("--project <projectId>", "needed when the slug is in more than one project")
  .action((ref: string, options: { project?: string }) => validatePipelineSet(ref, options));

const pipelineSetRuns = program.command("pipeline-set-runs").description("Read Pipeline Set runs (read-only)");
pipelineSetRuns
  .command("list")
  .description("List set runs, newest first")
  .option("--project <projectId>", "only this project")
  .option("--set <idOrSlug>", "only runs of this set")
  .option("--status <status>", "running | paused | failed | completed | cancelled ...")
  .option("--needs-me", "only runs that are paused or failed")
  .option("--json", "print JSON")
  .action((options: { project?: string; set?: string; status?: string; needsMe?: boolean; json?: boolean }) => listPipelineSetRuns(options));
pipelineSetRuns
  .command("status <runId>")
  .description("Show one set run: status, cost against the ceiling, and each step")
  .option("--json", "print JSON")
  .action((runId: string, options: { json?: boolean }) => showPipelineSetRun(runId, options));

const templates = program
  .command("templates")
  .description("Browse the Templates catalog and clone one into a project");
templates
  .command("list")
  .description("List templates")
  .option("--type <type>", "filter by type (pipeline-definition | data-table)")
  .option("--q <query>", "search name/description")
  .option("--page <page>", "page number")
  .option("--limit <limit>", "page size")
  .action((options: { type?: string; q?: string; page?: string; limit?: string }) =>
    listTemplates(options),
  );
templates
  .command("show <templateId>")
  .description("Show one template's detail")
  .allowUnknownOption()
  .action((templateId: string) => showTemplate(templateId));
templates
  .command("clone <templateId>")
  .description("Materialize a template into a project (pipeline definition or data table)")
  .allowUnknownOption()
  .option("--project <projectId>", "defaults to your oldest project if omitted")
  .option("--name <name>", "name for the materialized copy")
  .action((templateId: string, options: { project?: string; name?: string }) =>
    cloneTemplate(templateId, options),
  );

program
  .command("models")
  .description("List the catalog of supported models")
  .action(() => listModels());

const profile = program.command("profile").description("Your own profile");
profile.command("show").description("Show your profile").action(() => showProfile());
profile
  .command("update")
  .description("Update your full name / description")
  .option("--name <name>", "your full name")
  .option("--description <text>", "your description")
  .action((options: { name?: string; description?: string }) => updateProfile(options));

const messages = program.command("messages").description("Your messages");
messages.command("list").description("List your messages + unread count").action(() => listMessages());
messages
  .command("read <messageId>")
  .description("Mark one message read")
  .allowUnknownOption()
  .action((messageId: string) => readMessage(messageId));

const taskInputs = program
  .command("task-inputs")
  .description("Saved presets of a task's inputs");
taskInputs
  .command("list")
  .description("List task inputs (yours or published; --project scopes to one)")
  .option("--project <projectId>", "scope to one project")
  .action((options: { project?: string }) => listTaskInputs(options));
taskInputs
  .command("show <templateId>")
  .description("Show one task-input preset's full inputs")
  .allowUnknownOption()
  .action((templateId: string) => showTaskInput(templateId));
taskInputs
  .command("save <taskRunId>")
  .description("Save a task run's inputs as a new personal task-input preset")
  .allowUnknownOption()
  .requiredOption("--name <name>", "a name for the preset")
  .option("--description <text>", "a description")
  .action((taskRunId: string, options: { name?: string; description?: string }) =>
    saveTaskInputs(taskRunId, options),
  );

const partnerProfiles = program
  .command("partner-profiles")
  .description("Your partner profiles (publisher identities for tasks/apps)");
partnerProfiles
  .command("list")
  .description("List partner profiles you own")
  .action(() => listPartnerProfiles());
partnerProfiles
  .command("show <partnerProfileId>")
  .description("Show a partner profile's detail")
  .allowUnknownOption()
  .action((partnerProfileId: string) => showPartnerProfile(partnerProfileId));
partnerProfiles
  .command("create")
  .description("Create a partner profile (starts pending review)")
  .requiredOption("--name <name>", "display name")
  .requiredOption("--slug <slug>", "url slug")
  .requiredOption("--email <email>", "contact email")
  .option("--description <text>", "a description")
  .action((options: { name?: string; slug?: string; email?: string; description?: string }) =>
    createPartnerProfile(options),
  );
partnerProfiles
  .command("tasks <partnerProfileId>")
  .description("List tasks owned by a partner profile (your management view)")
  .allowUnknownOption()
  .action((partnerProfileId: string) => listPartnerProfileTasks(partnerProfileId));

const partners = program
  .command("partners")
  .description("Browse a partner's public page by slug");
partners
  .command("show <slug>")
  .description("A partner's public page")
  .allowUnknownOption()
  .action((slug: string) => showPartner(slug));
partners
  .command("tasks <slug>")
  .description("A partner's published tasks")
  .allowUnknownOption()
  .action((slug: string) => listPartnerTasks(slug));

program.parseAsync(process.argv);
