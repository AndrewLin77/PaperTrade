// ReplyBox — the box that opens under a comment when Reply is clicked (spec 2.24).
import type { CommentView } from '@papertrade/shared';
import { commentsApi, type CommentTargetRef } from '../../api/commentsApi';
import CommentComposer from './CommentComposer';

interface Props {
  target: CommentTargetRef;
  parentId: number;
  onReplied(reply: CommentView): void;
  onCancel(): void;
}

export default function ReplyBox({ target, parentId, onReplied, onCancel }: Props) {
  return (
    <div className="reply-box">
      <CommentComposer
        placeholder="Write a reply"
        submitLabel="Reply"
        busyLabel="Replying…"
        autoFocus
        onSubmit={async (body) => onReplied(await commentsApi.reply(target, parentId, body))}
        onCancel={onCancel}
      />
    </div>
  );
}
