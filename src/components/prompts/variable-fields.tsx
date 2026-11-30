"use client";

import { useId } from "react";

import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import {
  type TemplateVariable,
  valueFor,
  type VariableValues,
} from "@/lib/prompts/variables";

/**
 * One field per {{variable}}. An empty field uses the variable's default, or
 * leaves it as a variable if it has none. Used to fill in a prompt for
 * copying and for test runs.
 */
export function VariableFields({
  variables,
  values,
  onValuesChange,
}: {
  variables: TemplateVariable[];
  values: VariableValues;
  onValuesChange: (values: VariableValues) => void;
}) {
  const id = useId();
  return (
    <FieldGroup className="gap-4">
      {variables.map((variable, index) => {
        const fieldId = `${id}-${index}`;
        const hintId = `${fieldId}-hint`;
        const hasDefault = variable.defaultValue !== null;
        return (
          <Field key={variable.name}>
            <FieldLabel htmlFor={fieldId}>{variable.name}</FieldLabel>
            <Textarea
              id={fieldId}
              rows={1}
              value={valueFor(values, variable.name)}
              onChange={(event) =>
                onValuesChange({
                  ...values,
                  [variable.name]: event.target.value,
                })
              }
              placeholder={variable.defaultValue || undefined}
              className="max-h-48 min-h-9 resize-none"
              aria-describedby={hasDefault ? hintId : undefined}
            />
            {hasDefault ? (
              <FieldDescription id={hintId}>
                {variable.defaultValue
                  ? `Leave empty to use “${variable.defaultValue}”.`
                  : "Leave empty to leave it out."}
              </FieldDescription>
            ) : null}
          </Field>
        );
      })}
    </FieldGroup>
  );
}
