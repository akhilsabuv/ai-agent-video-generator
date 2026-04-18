'use client';

export function ModeSelector({value, onChange, disabled = false}) {
  const options = [
    {value: 'stock', label: 'Stock'},
    {value: 'motion', label: 'Motion'},
    {value: 'hybrid', label: 'Hybrid'}
  ];

  return (
    <fieldset className="choice-group">
      <legend>Visual Mode</legend>
      <div className="choice-grid">
        {options.map((option) => (
          <label className={`choice-card ${value === option.value ? 'choice-card-active' : ''}`} key={option.value}>
            <input
              checked={value === option.value}
              disabled={disabled}
              name="visual-mode"
              onChange={() => onChange(option.value)}
              type="radio"
              value={option.value}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
