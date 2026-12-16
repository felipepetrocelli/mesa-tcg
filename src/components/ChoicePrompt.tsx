/** Efeito do oponente em que você escolhe uma opção ("Your opponent chooses one"). */
export function ChoicePrompt({ title, src, options, onPick }: { title: string; src?: string; options: string[]; onPick: (i: number) => void }) {
  return (
    <div className="swap-win rep-win choice-win">
      <div className="eq-head">
        <div>
          <strong>🤔 {title}</strong>
          <div className="muted small">Efeito do oponente{src ? ` (${src})` : ''}. Você escolhe uma.</div>
        </div>
      </div>
      <div className="row choice-opts">
        {options.map((o, i) => (
          <button key={i} className={i === 0 ? 'primary' : ''} onClick={() => onPick(i)}>
            {o}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Robô escolhendo entre "o oponente compra N" (0) e "eu descarto K" (1): descarta se tiver mão de sobra. */
export const botChoosesTrash = (handSize: number, k: number) => handSize - k >= 3
