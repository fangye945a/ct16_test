/*
 * Copyright (c) 2026 Hunan OpenValley Digital Industry Development Co., Ltd.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *    http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { useRef, useState, type ComponentProps, type ChangeEvent, type CompositionEvent } from "react"

import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"

type TextElement = HTMLInputElement | HTMLTextAreaElement

type TextLimitProps = {
  value: string
  onValueChange: (value: string) => void
  maxLength?: number
  maxBytes?: number
  acceptValue?: (value: string) => boolean
}

function useLimitedText<T extends TextElement>({
  value, onValueChange, maxLength, maxBytes, acceptValue,
}: TextLimitProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const composing = useRef(false)
  const selection = useRef({ start: 0, end: 0 })

  const rememberSelection = (element: T) => {
    if (!composing.current) {
      selection.current = {
        start: element.selectionStart ?? 0,
        end: element.selectionEnd ?? 0,
      }
    }
  }

  const commit = (element: T) => {
    const next = element.value
    const allowed = (maxLength === undefined || next.length <= maxLength)
      && (maxBytes === undefined || new TextEncoder().encode(next).length <= maxBytes)
      && (acceptValue === undefined || acceptValue(next))
    if (allowed) {
      onValueChange(next)
      rememberSelection(element)
    } else {
      // 拒绝整次超限编辑，不截断原有尾部；恢复输入前的选区。
      element.value = value
      element.setSelectionRange(selection.current.start, selection.current.end)
    }
  }

  return {
    value: draft ?? value,
    onSelect: (event: { currentTarget: T }) => rememberSelection(event.currentTarget),
    onChange: (event: ChangeEvent<T>) => {
      if (composing.current) {
        setDraft(event.currentTarget.value)
      } else {
        commit(event.currentTarget)
      }
    },
    onCompositionStart: (event: CompositionEvent<T>) => {
      rememberSelection(event.currentTarget)
      composing.current = true
      setDraft(event.currentTarget.value)
    },
    onCompositionEnd: (event: CompositionEvent<T>) => {
      // 拼音等组合输入完成后再校验，候选文本不写入业务状态。
      composing.current = false
      setDraft(null)
      commit(event.currentTarget)
    },
  }
}

type LimitedInputProps = Omit<ComponentProps<typeof Input>,
  keyof TextLimitProps | "defaultValue" | "onChange" | "onCompositionStart" | "onCompositionEnd" | "onSelect" | "type">
  & TextLimitProps

function LimitedInput({ value, onValueChange, maxLength, maxBytes, acceptValue, ...props }: LimitedInputProps) {
  const handlers = useLimitedText<HTMLInputElement>({ value, onValueChange, maxLength, maxBytes, acceptValue })
  return <Input {...props} {...handlers} />
}

type LimitedTextareaProps = Omit<ComponentProps<typeof Textarea>,
  keyof TextLimitProps | "defaultValue" | "onChange" | "onCompositionStart" | "onCompositionEnd" | "onSelect">
  & TextLimitProps

function LimitedTextarea({ value, onValueChange, maxLength, maxBytes, acceptValue, ...props }: LimitedTextareaProps) {
  const handlers = useLimitedText<HTMLTextAreaElement>({ value, onValueChange, maxLength, maxBytes, acceptValue })
  return <Textarea {...props} {...handlers} />
}

export { LimitedInput, LimitedTextarea }
