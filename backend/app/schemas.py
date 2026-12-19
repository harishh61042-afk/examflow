from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class OptimizationWeights(BaseModel):
    preparation_gap: int = Field(default=5, ge=0, le=100)
    same_day: int = Field(default=7, ge=0, le=100)
    consecutive: int = Field(default=5, ge=0, le=100)
    hall_utilization: int = Field(default=2, ge=0, le=100)
    faculty_fairness: int = Field(default=3, ge=0, le=100)
    room_splitting: int = Field(default=8, ge=0, le=100)
    stability: int = Field(default=5, ge=0, le=100)


class SchedulingConfig(BaseModel):
    minimum_preparation_minutes: int = Field(default=720, ge=0, le=10080)
    max_exams_per_student_per_day: int = Field(default=2, ge=1, le=8)
    consecutive_gap_minutes: int = Field(default=90, ge=0, le=1440)
    time_limit_seconds: float = Field(default=3, ge=0.1, le=30)
    unavailable_days: list[str] = Field(default_factory=list)
    unavailable_slot_ids: list[str] = Field(default_factory=list)
    unavailable_hall_ids: list[str] = Field(default_factory=list)
    unavailable_faculty_ids: list[str] = Field(default_factory=list)
    weights: OptimizationWeights = Field(default_factory=OptimizationWeights)


class ScheduleRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    studentRows: list[dict[str, Any]] = Field(default_factory=list)
    registrationRows: list[dict[str, Any]] = Field(default_factory=list)
    slotRows: list[dict[str, Any]] = Field(default_factory=list)
    hallRows: list[dict[str, Any]] = Field(default_factory=list)
    facultyRows: list[dict[str, Any]] = Field(default_factory=list)
    lockedExams: dict[str, str] = Field(default_factory=dict)
    existingExams: list[dict[str, Any]] = Field(default_factory=list)
    config: SchedulingConfig = Field(default_factory=SchedulingConfig)


class AnalysisRequest(BaseModel):
    exams: list[dict[str, Any]] = Field(default_factory=list)
    registrationRows: list[dict[str, Any]] = Field(default_factory=list)
    studentRows: list[dict[str, Any]] = Field(default_factory=list)
    slotRows: list[dict[str, Any]] = Field(default_factory=list)
    hallRows: list[dict[str, Any]] = Field(default_factory=list)
    facultyRows: list[dict[str, Any]] = Field(default_factory=list)
    lockedExams: dict[str, str] = Field(default_factory=dict)
    config: SchedulingConfig = Field(default_factory=SchedulingConfig)


class SimulationRequest(BaseModel):
    generation_id: str
    exams: list[dict[str, Any]]
    scenario: dict[str, Any]


class ApprovalRequest(AnalysisRequest):
    cycle_name: str = "Imported examination cycle"
