import type { Route } from "./+types/route";
import type { EntryKindRow } from "~/lib/timeline/entryPage.sync";

import { todoPages } from "@caretook/data/i18n";
import { type MouseEvent, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { EditorAvatars, LiveNotesEditor } from "~/components/notes";
import { QuickTags, useRecordTags } from "~/components/tags";
import { TodoMenu, useTodoTick } from "~/components/todos";
import { PageBack } from "~/components/shell";
import { Message, Notice, Page, Section, useLostFocus } from "~/components/ui";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { sessionContext } from "~/lib/auth/session";
import { useText } from "~/lib/i18n/useText";
import { backIsHistoryStep } from "~/lib/appointments/plannerReturn";
import { getSync, useLiveQuery } from "~/lib/sync";
import { entryKindQuery } from "~/lib/timeline/entryPage.sync";
import { todoOriginFromState } from "~/lib/todos/todoOrigin";
import { useMentionProviders } from "~/lib/providers/mentionProviders.sync";
import { EntryFiles } from "../entry/EntryFiles";
import { useRecordPhoto } from "../entry/useAddPhoto";
import { loadTodo } from "./loadTodo";
import { TodoCompletion } from "./TodoCompletion";
import { TodoDetails } from "./TodoDetails";
import { TodoHeader } from "./TodoHeader";
import { TodoLinks } from "./TodoLinks";
import { TodoParentLink, TodoSubtasks } from "./TodoSubtasks";
import { useLeaveOnDelete } from "./useLeaveOnDelete";
import { useTodoNotes } from "./useTodoNotes";
import { useTodoPage } from "./useTodoPage";
import { useTodoSubtasks } from "./useTodoSubtasks";
import { canCompleteTodo } from "@caretook/data/domain";

// Shared by web + native. A todo's page: who it's for, when it's due, who
// finished it, the complete or reopen button for whoever may complete it,
// and its shared live notes (what the pharmacy said). All local and live,
// like the medication page; the notes are the todo's document (its id is
// the todo's), created on the first real change. Writers edit (the list's
// sheet), manage tags, reopen and delete from the header's ⋯ (`TodoMenu`, the rows' own). Back goes
// to the screen it was opened from (`todoOrigin.ts`), else the Todos list. The easy roles read it (their
// own todos they tick) and go back to the timeline: their pages hold no
// links onward to the Todos list, providers or medications. Status (Mark done) is a Details row;
// the links come after the notes (B-2471).

const NO_ENTRY: EntryKindRow[] = [];

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: pageTitle(loaderData?.todo.title) }];
}

export async function clientLoader({ params, context }: Route.ClientLoaderArgs) {
  getGroup(context);
  const { db } = context.get(sessionContext);
  return loadTodo(db, params.groupId, params.todoId);
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function Todo(props: Route.ComponentProps) {
  // Another todo is another page (and another document): start fresh.
  return <TodoPage key={props.loaderData.todo.id} {...props} />;
}

function TodoPage({ loaderData, params }: Route.ComponentProps) {
  const t = useText(todoPages);
  const { groupId, todoId } = params;
  // Live: a role changed on another device shows without a reload.
  const group = useGroup();
  // Read once: after sign-out closes the database, this page may render once more before it goes.
  const [db] = useState(getSync);
  const location = useLocation();
  // Read once, as the page opens: a sheet opened over it and closed keeps its way back.
  const [origin] = useState(() => todoOriginFromState(groupId, location.state as unknown, group.easyRole));
  const listUrl = origin.url;
  const entryKind = entryKindQuery(origin.entryId ?? "", groupId);
  const [entry] = useLiveQuery<EntryKindRow>(entryKind.sql, entryKind.params, NO_ENTRY);
  const entryWord =
    entry?.kind === "event" || entry?.kind === "labResults" || entry?.kind === "paperwork"
      ? entry.kind
      : "note";
  const listLabel = t(`page.back.${origin.where === "entry" ? entryWord : origin.where}`);
  const page = useTodoPage(groupId, todoId, loaderData);
  const { todo, deleted } = page;
  // Deleted by someone else: focus that was on what goes with it goes to the notice.
  const deletedNotice = useLostFocus(deleted);
  const tree = useTodoSubtasks(todo, loaderData);
  const tick = useTodoTick(groupId);
  const mayComplete = canCompleteTodo({ role: group.role, userId: group.userId, todo: todo });
  const { ensureSaved, saveError } = useTodoNotes(todoId, loaderData.hasDocument);
  const photo = useRecordPhoto("todo", todoId, group.canWrite);
  // The group's providers, for mentions in the notes (chips only: nothing links here).
  const mentionProviders = useMentionProviders(groupId);

  const navigate = useNavigate();
  const { deleting, deleteFailed } = useLeaveOnDelete({
    db,
    groupId,
    deleted,
    origin,
    easy: group.easyRole,
  });
  // Right after its opener in history: a step back, so that screen's scroll (and its own way back) return.
  const goBack = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    const idx: unknown = (window.history.state as { idx?: unknown } | null)?.idx;
    if (!backIsHistoryStep({ from: origin.url, idx: origin.idx }, listUrl, idx)) return;
    event.preventDefault();
    void navigate(-1);
  };

  // Tags: plain chips for every role; tagging is the ⋯'s Manage tags (`TodoMenu`).
  const tags = useRecordTags("todo", todoId);

  return (
    <Page bands width="frame" data-todo-page={todoId}>
      <Section>
        <PageBack to={listUrl} label={listLabel} onClick={goBack} />

        <TodoHeader
          title={todo.title}
          state={page.state}
          via={todo.via}
          editors={!deleted && <EditorAvatars documentId={todoId} groupId={groupId} viewerId={db.userId} />}
          actions={
            group.canWrite &&
            !deleted && <TodoMenu todo={todo} onDelete={deleting} onDeleteFailed={deleteFailed} />
          }
          tags={
            !deleted &&
            tags.length > 0 && (
              <QuickTags
                target="todo"
                recordId={todoId}
                label={todo.title}
                createdBy={todo.createdBy}
                max={null}
                tags={tags}
                readOnly
              />
            )
          }
        />
        {!deleted && <TodoParentLink groupId={groupId} parent={tree.parent} />}
      </Section>

      {deleted ? (
        <Section>
          <Notice
            ref={deletedNotice}
            tone="error"
            action={{
              label: group.easyRole ? t("page.backTo.timeline") : t("page.backTo.todos"),
              to: todoOriginFromState(groupId, null, group.easyRole).url,
            }}
            data-todo-deleted=""
          >
            {t("page.deleted")}
          </Notice>
        </Section>
      ) : (
        <>
          <TodoDetails
            todo={todo}
            nameOf={page.nameOf}
            me={group.userId}
            now={page.now}
            timeZone={page.timeZone}
            zoneNote={page.zoneNote}
            status={
              mayComplete && (
                <TodoCompletion
                  title={todo.title}
                  done={!!todo.doneAt}
                  busy={tick.busy}
                  error={tick.error}
                  progress={tree.subtasks.length ? tree.progress : undefined}
                  who={group}
                  onComplete={() => void tick.complete(todo)}
                  onReopen={() => void tick.reopen(todo)}
                />
              )
            }
          />

          <TodoSubtasks
            todo={todo}
            ancestors={tree.ancestors}
            chain={tree.chain}
            subtasks={tree.subtasks}
            descendants={tree.descendants}
            progress={tree.progress}
            progressOf={tree.progressOf}
            nameOf={page.nameOf}
            now={page.now}
            timeZone={page.timeZone}
          />

          <Section
            title={t("page.notes.title")}
            id="notes"
            description={group.canWrite ? t("page.notes.writer") : t("page.notes.reader")}
          >
            {saveError && <Message tone="error">{saveError}</Message>}
            <LiveNotesEditor
              key={todoId}
              label={t("page.notes.label", { title: todo.title })}
              db={db}
              documentId={todoId}
              groupId={groupId}
              canWrite={group.canWrite}
              initial={loaderData.initial}
              ensureSaved={ensureSaved}
              providers={mentionProviders}
              owner={photo.owner}
              onAddPhoto={photo.onAddPhoto}
              linkMentions={!group.easyRole}
            />
            {photo.input && <input {...photo.input} />}
            <EntryFiles owner={photo.owner} canAdd={group.canWrite} look="flush" />
          </Section>

          <TodoLinks groupId={groupId} todo={todo} loaded={loaderData.linkRows} linkPages={!group.easyRole} />
        </>
      )}
    </Page>
  );
}
