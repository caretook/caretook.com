import type { Route } from "./+types/route";

import { todoPages } from "@caretook/data/i18n";
import { canTagRecord } from "@caretook/data/schema";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { EditorAvatars, LiveNotesEditor } from "~/components/notes";
import { QuickTags, useRecordTags } from "~/components/tags";
import { TodoMenu, useTodoTick } from "~/components/todos";
import { BackLink, Message, Notice, Page, Section, useLostFocus } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { sessionContext } from "~/lib/auth/session";
import { useText } from "~/lib/i18n/useText";
import { getSync } from "~/lib/sync";
import { listSearchFromState } from "~/lib/todos/todoSheets";
import { useMentionProviders } from "~/lib/providers/mentionProviders.sync";
import { loadTodo } from "./loadTodo";
import { TodoCompletion } from "./TodoCompletion";
import { TodoDetails } from "./TodoDetails";
import { TodoHeader } from "./TodoHeader";
import { TodoLinks } from "./TodoLinks";
import { TodoParentLink, TodoSubtasks } from "./TodoSubtasks";
import { useTodoNotes } from "./useTodoNotes";
import { useTodoPage } from "./useTodoPage";
import { useTodoSubtasks } from "./useTodoSubtasks";
import { canCompleteTodo } from "@caretook/data/domain";

// Shared by web + native. A todo's page: who it's for, when it's due, who
// finished it, the complete or reopen button for whoever may complete it,
// and its shared live notes (what the pharmacy said). All local and live,
// like the medication page; the notes are the todo's document (its id is
// the todo's), created on the first real change. Writers edit (the list's
// sheet), reopen and delete from the header's ⋯ (`TodoMenu`, the rows' own). The easy roles read it (their
// own todos they tick) and go back to the timeline: their pages hold no
// links onward to the Todos list, providers or medications.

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
  const listUrl = group.easyRole
    ? appUrls.timeline(groupId)
    : appUrls.todos(groupId, listSearchFromState(location.state as unknown));
  const listLabel = group.easyRole ? t("page.back.timeline") : t("page.back.todos");
  const page = useTodoPage(groupId, todoId, loaderData);
  const { todo, deleted } = page;
  // Deleted by someone else: focus that was on what goes with it goes to the notice.
  const deletedNotice = useLostFocus(deleted);
  const tree = useTodoSubtasks(todo, loaderData);
  const tick = useTodoTick(groupId);
  const mayComplete = canCompleteTodo({ role: group.role, userId: group.userId, todo: todo });
  const { ensureSaved, saveError } = useTodoNotes(todoId, loaderData.hasDocument);
  // The group's providers, for mentions in the notes (chips only: nothing links here).
  const mentionProviders = useMentionProviders(groupId);

  // Deleted from here: back to the list (the page would only say it's gone). Counts the deletes sent
  // and not failed: one that failed leaves a later delete by someone else to read as theirs, and
  // doesn't hide another still in flight.
  const navigate = useNavigate();
  const removedHere = useRef(0);
  const deleting = useCallback(() => void (removedHere.current += 1), []);
  const deleteFailed = useCallback(() => void (removedHere.current -= 1), []);
  useEffect(() => {
    if (deleted && removedHere.current > 0) void navigate(listUrl, { replace: true });
  }, [deleted, navigate, listUrl]);

  // Tags: every chip for every role; × and Add tag for a writer (`QuickTags`).
  const tags = useRecordTags("todo", todoId);
  const mayTag = canTagRecord(group.role, { target: "todo", createdBy: todo.createdBy }, group.userId);

  return (
    <Page bands data-todo-page={todoId}>
      <Section>
        <BackLink to={listUrl} label={listLabel} />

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
            (mayTag || tags.length > 0) && (
              <QuickTags
                target="todo"
                recordId={todoId}
                label={todo.title}
                createdBy={todo.createdBy}
                max={null}
                tags={tags}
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
              to: listUrl,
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

          <TodoLinks groupId={groupId} todo={todo} loaded={loaderData.linkRows} linkPages={!group.easyRole} />

          {mayComplete && (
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
          )}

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
              linkMentions={!group.easyRole}
            />
          </Section>
        </>
      )}
    </Page>
  );
}
