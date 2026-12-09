import { Controller, type UseFormRegisterReturn } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { GiftMessageState } from '@/features/gift-message/hooks/use-gift-message-state';
import {
  OCCASIONS,
  RELATIONSHIPS,
  TONES,
} from '@/features/gift-message/model/options';

type SuggestionFormProps = {
  form: GiftMessageState['form'];
  onSubmit: GiftMessageState['submit'];
  isLoading: boolean;
};

export function SuggestionForm({
  form,
  onSubmit,
  isLoading,
}: SuggestionFormProps) {
  const { register, control, formState } = form;
  return (
    <form onSubmit={onSubmit} noValidate>
      <FieldGroup>
        <LabelInput
          label="Ocasião"
          placeholder="ex.: Aniversário"
          options={OCCASIONS}
          error={formState.errors.occasion?.message}
          registration={register('occasion')}
        />
        <LabelInput
          label="Relacionamento"
          placeholder="ex.: Amiga"
          options={RELATIONSHIPS}
          error={formState.errors.relationship?.message}
          registration={register('relationship')}
        />
        <Controller
          control={control}
          name="tone"
          render={({ field }) => (
            <FieldSet>
              <FieldLegend variant="label">Tom</FieldLegend>
              <ToggleGroup
                type="single"
                variant="outline"
                className="w-full"
                value={field.value}
                onValueChange={(tone) => {
                  // Radix sends an empty value when the pressed item is clicked again.
                  if (tone) field.onChange(tone);
                }}
              >
                {TONES.map(({ value, label }) => (
                  <ToggleGroupItem
                    key={value}
                    value={value}
                    className="h-11 flex-1"
                  >
                    {label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </FieldSet>
          )}
        />
        <Button type="submit" className="h-11 w-full" disabled={isLoading}>
          {isLoading ? 'Escrevendo…' : 'Gerar mensagens'}
        </Button>
      </FieldGroup>
    </form>
  );
}

type LabelInputProps = {
  label: string;
  placeholder: string;
  options: readonly { label: string }[];
  error: string | undefined;
  registration: UseFormRegisterReturn;
};

function LabelInput({
  label,
  placeholder,
  options,
  error,
  registration,
}: LabelInputProps) {
  const id = registration.name;
  return (
    <Field data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        list={`${id}-options`}
        placeholder={placeholder}
        autoComplete="off"
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        className="h-11"
        {...registration}
      />
      <datalist id={`${id}-options`}>
        {options.map(({ label: option }) => (
          <option key={option} value={option} />
        ))}
      </datalist>
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </Field>
  );
}
