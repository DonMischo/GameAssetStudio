"""Single-speaker fine-tune of Qwen3-TTS 1.7B Base.

Changed copy of finetuning/sft_12hz.py from QwenLM/Qwen3-TTS (Copyright 2026 The Alibaba Qwen team, Apache-2.0).
Changes: attention "sdpa" instead of flash-attn (no Windows build), no tensorboard, saves only after the last
epoch, and does not copy the base weights before overwriting them.
"""
import argparse
import json
import os
import shutil
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "vendor", "qwen"))

import torch
from accelerate import Accelerator
from qwen_dataset import TTSDataset
from qwen_tts.inference.qwen3_tts_model import Qwen3TTSModel
from safetensors.torch import save_file
from torch.optim import AdamW
from torch.utils.data import DataLoader
from transformers import AutoConfig


def train():
    parser = argparse.ArgumentParser()
    parser.add_argument("--init_model_path", required=True)
    parser.add_argument("--output_model_path", required=True)
    parser.add_argument("--train_jsonl", required=True)
    parser.add_argument("--batch_size", type=int, default=4)
    parser.add_argument("--lr", type=float, default=2e-6)
    parser.add_argument("--num_epochs", type=int, default=10)
    parser.add_argument("--speaker_name", default="custom")
    args = parser.parse_args()

    accelerator = Accelerator(gradient_accumulation_steps=4, mixed_precision="bf16")
    path = args.init_model_path
    qwen3tts = Qwen3TTSModel.from_pretrained(path, torch_dtype=torch.bfloat16, attn_implementation="sdpa")
    config = AutoConfig.from_pretrained(path)

    with open(args.train_jsonl, encoding="utf-8") as f:
        rows = [json.loads(line) for line in f]
    data = TTSDataset(rows, qwen3tts.processor, config)
    loader = DataLoader(data, batch_size=args.batch_size, shuffle=True, collate_fn=data.collate_fn)
    optimizer = AdamW(qwen3tts.model.parameters(), lr=args.lr, weight_decay=0.01)
    model, optimizer, loader = accelerator.prepare(qwen3tts.model, optimizer, loader)
    model.train()
    speaker = None

    for epoch in range(args.num_epochs):
        for step, batch in enumerate(loader):
            with accelerator.accumulate(model):
                input_ids = batch["input_ids"]
                codec_ids = batch["codec_ids"]
                codec_mask = batch["codec_mask"]
                attention_mask = batch["attention_mask"]
                text_mask = batch["text_embedding_mask"]
                codec_embedding_mask = batch["codec_embedding_mask"]

                embedding = model.speaker_encoder(batch["ref_mels"].to(model.device).to(model.dtype)).detach()
                if speaker is None:
                    speaker = embedding

                text_embedding = model.talker.model.text_embedding(input_ids[:, :, 0]) * text_mask
                codec_embedding = model.talker.model.codec_embedding(input_ids[:, :, 1]) * codec_embedding_mask
                codec_embedding[:, 6, :] = embedding
                inputs = text_embedding + codec_embedding
                for i in range(1, 16):
                    part = model.talker.code_predictor.get_input_embeddings()[i - 1](codec_ids[:, :, i])
                    inputs = inputs + part * codec_mask.unsqueeze(-1)

                outputs = model.talker(inputs_embeds=inputs[:, :-1, :], attention_mask=attention_mask[:, :-1],
                                       labels=batch["codec_0_labels"][:, 1:], output_hidden_states=True)
                hidden = outputs.hidden_states[0][-1]
                _, sub_loss = model.talker.forward_sub_talker_finetune(codec_ids[codec_mask],
                                                                       hidden[codec_mask[:, :-1]])
                loss = outputs.loss + 0.3 * sub_loss
                accelerator.backward(loss)
                if accelerator.sync_gradients:
                    accelerator.clip_grad_norm_(model.parameters(), 1.0)
                optimizer.step()
                optimizer.zero_grad()
            if step % 10 == 0:
                print(f"epoch {epoch + 1}/{args.num_epochs} step {step} loss {loss.item():.4f}", flush=True)

    out = args.output_model_path
    def skip(folder, names):  # not the base weights (rewritten below); speech_tokenizer/ keeps its own
        return [n for n in names if n == ".cache" or (n == "model.safetensors" and os.path.samefile(folder, path))]

    shutil.copytree(path, out, dirs_exist_ok=True, ignore=skip)
    with open(os.path.join(path, "config.json"), encoding="utf-8") as f:
        settings = json.load(f)
    settings["tts_model_type"] = "custom_voice"
    talker = settings.get("talker_config", {})
    talker["spk_id"] = {args.speaker_name: 3000}
    talker["spk_is_dialect"] = {args.speaker_name: False}
    settings["talker_config"] = talker
    with open(os.path.join(out, "config.json"), "w", encoding="utf-8") as f:
        json.dump(settings, f, indent=2, ensure_ascii=False)

    state = {k: v.detach().cpu() for k, v in accelerator.unwrap_model(model).state_dict().items()
             if not k.startswith("speaker_encoder")}
    weight = state["talker.model.codec_embedding.weight"]
    weight[3000] = speaker[0].detach().cpu().to(weight.dtype)
    save_file(state, os.path.join(out, "model.safetensors"))
    print(f"saved {out}", flush=True)


if __name__ == "__main__":
    train()
