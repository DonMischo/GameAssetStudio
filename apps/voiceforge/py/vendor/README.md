Training scripts copied unchanged from the engines' own repositories (all Apache-2.0):

- train_voxcpm_finetune.py: OpenBMB/VoxCPM, tag 2.0.3, scripts/
- qwen/prepare_data.py, qwen/qwen_dataset.py (their dataset.py): QwenLM/Qwen3-TTS, commit 022e286, finetuning/

workers/qwen_train.py is a changed copy of QwenLM's finetuning/sft_12hz.py. Chatterbox's trainer is part of its package.
