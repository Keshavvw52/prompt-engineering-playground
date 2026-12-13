from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, validator
from sqlalchemy.orm import Session

from backend.models.database import get_db
from backend.services.llm_service import call_llm
from backend.services.prompt_service import apply_technique, resolve_variables
import asyncio
from typing import List

router = APIRouter()


class PromptConfig(BaseModel):
    user_prompt: str
    system_prompt: str = ""
    technique: str = "zero-shot"
    variables: dict = Field(default_factory=dict)
    temperature: float = 0.7
    max_tokens: int = 1024
    top_p: float = 0.95
    model: str = ""


class CompareRequest(BaseModel):
    prompt_a: PromptConfig
    prompt_b: PromptConfig



class SweepRequest(BaseModel):
    user_prompt: str
    system_prompt: str = ""
    temperatures: List[float] = Field(
        default_factory=lambda: [0.2, 0.7, 1.2]
    )
    max_tokens: int = 512
    model: str = ""

    @validator("temperatures")
    def validate_temperatures(cls, v):
        if len(v) > 5:
            raise ValueError("Maximum 5 temperature values allowed")
        return v


@router.post("/compare")
async def compare(req: CompareRequest, db: Session = Depends(get_db)):
    try:
        async def run_prompt(cfg: PromptConfig):
            prompt = resolve_variables(cfg.user_prompt, cfg.variables)
            prompt = apply_technique(prompt, cfg.technique)
            return await call_llm(
                user_prompt=prompt,
                system_prompt=cfg.system_prompt,
                temperature=cfg.temperature,
                max_tokens=cfg.max_tokens,
                top_p=cfg.top_p,
                model=cfg.model,
            )

        result_a, result_b = await asyncio.gather(run_prompt(req.prompt_a), run_prompt(req.prompt_b))
        return {"result_a": result_a, "result_b": result_b}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/sweep")
async def sweep(req: SweepRequest, db: Session = Depends(get_db)):
    try:
        async def run(temp):
            result = await call_llm(
                user_prompt=req.user_prompt,
                system_prompt=req.system_prompt,
                temperature=temp,
                max_tokens=req.max_tokens,
                model=req.model,
            )
            return {"temperature": temp, **result}

        results = await asyncio.gather(*[run(t) for t in req.temperatures])
        return {"results": list(results)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
