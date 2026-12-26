import { useState } from 'react'
import { ago, api, day, type Inquiry } from '../api'
import { INSTAGRAM, OPERATOR } from '../config'
import { AskButton, Empty, Field, InstagramLink, InstagramRow, Loading, Notice, Seg, onSubmit, useApp, useGet, useRun } from '../ui'

type Filter = 'all' | 'waiting' | 'answered'

const LockIcon = () => (
  <svg className="inq-lock" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M17 10h-1V7a4 4 0 00-8 0v3H7a2 2 0 00-2 2v8a2 2 0 002 2h10a2 2 0 002-2v-8a2 2 0 00-2-2zm-7-3a2 2 0 114 0v3h-4V7z" />
  </svg>
)

export function Inquiries() {
  const { me, state } = useApp()
  const { data: items, error } = useGet<Inquiry[]>('/inquiries')
  const { busy, run } = useRun()
  const [filter, setFilter] = useState<Filter>('all')
  const [writing, setWriting] = useState(false)
  const [secret, setSecret] = useState<'public' | 'secret'>('secret')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')

  const canWrite = !!me?.profile && !me.profile.banned
  const waiting = items?.filter((x) => !x.answered).length ?? 0
  const answered = items?.filter((x) => x.answered).length ?? 0
  const shown = (items ?? []).filter((x) => (filter === 'waiting' ? !x.answered : filter === 'answered' ? x.answered : true))

  const submit = (f: Record<string, FormDataEntryValue>) => {
    void f
    void run(
      () => api('POST', '/inquiries', { title, body, secret: secret === 'secret' }),
      '문의를 남겼어요',
    ).then((ok) => {
      if (ok) {
        setTitle('')
        setBody('')
        setSecret('secret')
        setFilter('all')
        setWriting(false)
      }
    })
  }

  return (
    <>
      <div className="page-head">
        <div className="head">
          <h1>문의 게시판</h1>
          {canWrite && !writing && (
            <button type="button" className="main fit" onClick={() => setWriting(true)}>
              문의 남기기
            </button>
          )}
        </div>
        <p className="hint">궁금한 점이나 오류 제보를 공개글·비밀글로 남길 수 있어요</p>
      </div>

      {!me && (
        <section className="card inq-prompt">
          <p className="hint">공개글은 로그인 없이 볼 수 있고, 글을 쓰거나 내 비밀글을 보려면 로그인해 주세요.</p>
          <a className="button ghost fit" href="#/login">로그인하기</a>
        </section>
      )}
      {me && !me.profile && (
        <section className="card inq-prompt">
          <p className="hint">문의 글을 남기려면 가입을 마쳐 주세요.</p>
          <a className="button ghost fit" href="#/login">가입하기</a>
        </section>
      )}
      {me?.profile?.banned && (
        <Notice tone="warn" title="이용이 제한된 계정이에요">
          글 작성은 제한돼요. 문의는 <InstagramLink label={OPERATOR.contact} />로 보내 주세요.
        </Notice>
      )}

      {canWrite && writing && (
        <section className="narrow">
          <form className="card form-card" onSubmit={onSubmit(submit)}>
            <div className="head">
              <h2>새 문의</h2>
              <button type="button" className="quiet" onClick={() => setWriting(false)}>닫기</button>
            </div>
            <Seg
              label="공개 여부"
              value={secret}
              items={{ secret: '비밀글', public: '공개글' }}
              onPick={setSecret}
            />
            <p className="hint">
              {secret === 'secret'
                ? '비밀글은 작성자와 운영자(문의 답변 도구 포함)만 내용을 봐요.'
                : '공개글은 누구나 제목과 내용을 볼 수 있어요.'}
            </p>
            <Field label="제목" hint={`${title.length} / 60자`}>
              <input
                name="title"
                required
                minLength={2}
                maxLength={60}
                placeholder="예: 영수증 올리기가 안 돼요"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </Field>
            <Field label="내용" hint={`${body.length} / 500자`}>
              <textarea
                name="body"
                required
                minLength={2}
                maxLength={500}
                rows={4}
                placeholder="상황을 자세히 적어 주세요"
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
            </Field>
            <Notice>
              계좌번호·주민등록번호·연락처는 적지 마세요. 비밀글도 운영자와 운영자 토큰을 쓰는 AI 답변 도구가 볼 수 있어요.
            </Notice>
            <div className="action-pair">
              <button type="button" className="ghost" onClick={() => setWriting(false)}>취소</button>
              <button type="submit" className="main" disabled={busy}>등록하기</button>
            </div>
          </form>
        </section>
      )}

      <div className="inq-filters" role="tablist" aria-label="문의 상태">
        <button type="button" role="tab" aria-selected={filter === 'all'} onClick={() => setFilter('all')}>
          전체 <span>{items?.length ?? 0}</span>
        </button>
        <button type="button" role="tab" aria-selected={filter === 'waiting'} onClick={() => setFilter('waiting')}>
          답변 대기 <span>{waiting}</span>
        </button>
        <button type="button" role="tab" aria-selected={filter === 'answered'} onClick={() => setFilter('answered')}>
          답변 완료 <span>{answered}</span>
        </button>
      </div>

      {!items ? (
        <Loading error={error} />
      ) : shown.length === 0 ? (
        <Empty title={filter === 'all' ? '아직 올라온 문의가 없어요' : '해당하는 문의가 없어요'}>
          {filter === 'all' ? `궁금한 점이 있으면 위 버튼이나 ${INSTAGRAM.handle} DM으로 남겨 주세요.` : undefined}
        </Empty>
      ) : (
        <ul className="cards">
          {shown.map((item) => (
            <InquiryCard key={item.id} item={item} now={state.now} isAdmin={!!me?.admin} />
          ))}
        </ul>
      )}

      <InstagramRow title="DM으로도 문의할 수 있어요" text="빠른 확인이나 사진 첨부가 필요하면 편하게 DM 보내 주세요" />
    </>
  )
}

function InquiryCard({ item, now, isAdmin }: { item: Inquiry; now: string; isAdmin: boolean }) {
  const { busy, run } = useRun()
  const [open, setOpen] = useState(item.mine || isAdmin)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(item.answer ?? '')
  const readable = item.body !== undefined

  const saveAnswer = () => {
    void run(
      () => api('POST', `/admin/inquiries/${item.id}`, { answer: draft }),
      draft.trim() ? '답변을 저장했어요' : '답변을 지웠어요',
    ).then((ok) => {
      if (ok) setEditing(false)
    })
  }

  return (
    <li className={`card inq-card ${item.mine ? 'mine' : ''}`}>
      <div className="inq-badges">
        {item.secret && <span className="inq-badge secret">비밀</span>}
        <span className={`inq-badge ${item.answered ? 'done' : 'wait'}`}>{item.answered ? '답변 완료' : '답변 대기'}</span>
        {item.mine && <span className="inq-badge mine">내 글</span>}
      </div>

      {readable ? (
        <button
          type="button"
          className="inq-toggle"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <span className="inq-title-wrap">
            {item.secret && <LockIcon />}
            <strong>{item.title}</strong>
          </span>
          <span className={`inq-caret ${open ? 'open' : ''}`} aria-hidden="true" />
        </button>
      ) : (
        <div className="inq-title-wrap locked">
          <LockIcon />
          <strong>{item.title}</strong>
        </div>
      )}

      <p className="hint inq-meta">{item.authorLabel} · {ago(item.createdAt, now)}</p>

      {readable && open && (
        <div className="inq-detail">
          <p className="inq-body">{item.body}</p>

          {item.answered && item.answer && !editing && (
            <div className="inq-answer">
              <div className="inq-answer-head">
                <strong>운영팀 답변</strong>
                {item.answeredAt && <span className="hint">{day(item.answeredAt)}</span>}
              </div>
              <p className="inq-body">{item.answer}</p>
            </div>
          )}

          {isAdmin && editing && (
            <form className="inq-admin-form" onSubmit={onSubmit(() => saveAnswer())}>
              <Field label="답변" hint={`${draft.length} / 500자 · 비우고 저장하면 답변을 지워요`}>
                <textarea
                  name="answer"
                  rows={4}
                  maxLength={500}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />
              </Field>
              <div className="row">
                <button type="submit" className="main fit" disabled={busy}>저장</button>
                <button type="button" className="ghost fit" onClick={() => { setDraft(item.answer ?? ''); setEditing(false) }}>취소</button>
              </div>
            </form>
          )}

          {(item.canDelete || (isAdmin && !editing)) && (
            <div className="foot-actions">
              {isAdmin && !editing && (
                <button type="button" className="ghost fit" onClick={() => { setDraft(item.answer ?? ''); setEditing(true) }}>
                  {item.answered ? '답변 수정' : '답변하기'}
                </button>
              )}
              {item.canDelete && (
                <AskButton
                  label="삭제"
                  kind="quiet"
                  disabled={busy}
                  title="이 문의를 삭제할까요?"
                  text="삭제하면 되돌릴 수 없어요."
                  yes="삭제하기"
                  onYes={() => void run(() => api('POST', `/inquiries/${item.id}/delete`), '삭제했어요')}
                />
              )}
            </div>
          )}
        </div>
      )}
    </li>
  )
}
