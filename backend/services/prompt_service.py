import re
from typing import Dict


TECHNIQUE_PREFIXES = {
    "zero-shot": "",
    "few-shot": (
        "Use the examples in the task below as the pattern for your answer. "
        "Match their format, tone and level of detail.\n\n"
    ),
    "chain-of-thought": (
        "Think through the problem step by step, showing your reasoning, "
        "then give the final answer on its own line.\n\n"
    ),
    "role-based": "You are a domain expert in the subject of this task. Answer with that expertise.\n\n",
    "output-format": (
        "Follow the output format requested below exactly. "
        "Do not add any text outside that format.\n\n"
    ),
    "react": (
        "Solve this using the ReAct pattern. Alternate Thought, Action and Observation "
        "steps as needed, then finish with a line starting with 'Final Answer:'.\n\n"
    ),
}


def apply_technique(prompt: str, technique: str) -> str:
    prefix = TECHNIQUE_PREFIXES.get(technique, "")
    return prefix + prompt


def resolve_variables(prompt: str, variables: dict) -> str:
    def replacer(match):
        key = match.group(1).strip()
        return variables.get(key, match.group(0))
    return re.sub(r"\{\{(.+?)\}\}", replacer, prompt)


def extract_variables(prompt: str) -> list:
    return list(set(re.findall(r"\{\{(.+?)\}\}", prompt)))