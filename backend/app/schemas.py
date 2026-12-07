from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Search(StrictModel):
    dataset_id: str
    query: str = Field(default="", max_length=2000)
    filters: dict = Field(default_factory=dict)
    offset: int = Field(default=0, ge=0)
    limit: int = Field(default=100, ge=1, le=1000)
    sort: Literal["relevance", "name", "missing_percent", "position"] = "relevance"
    descending: bool = False


class Selection(StrictModel):
    dataset_id: str
    variable_ids: list[str] = Field(min_length=1, max_length=50000)


class Verification(StrictModel):
    dataset_id: str
    names: str = Field(max_length=100000)


class Derived(StrictModel):
    dataset_id: str
    name: str = Field(min_length=1, max_length=200)
    sources: list[str] = Field(max_length=1000)
    operation: Literal["sum", "mean", "recode", "reverse", "add", "subtract", "multiply", "divide"]
    mapping: dict[str, float | None] = Field(default_factory=dict)
    minimum: float | None = None
    maximum: float | None = None
    coding_source: str = Field(default="", max_length=2000)
    confirmed: bool = False


class Export(StrictModel):
    dataset_id: str
    variable_ids: list[str] = Field(default_factory=list, max_length=50000)
    query: str = ""
    filters: dict = Field(default_factory=dict)
    format: Literal["csv", "xlsx", "json", "txt", "html", "pdf"] = "csv"
    content: Literal["metadata", "data", "names", "missing", "categories"] = "metadata"


class Collection(StrictModel):
    name: str = Field(min_length=1, max_length=200)
    dataset_id: str
    variable_ids: list[str] = Field(default_factory=list, max_length=50000)
    notes: str = Field(default="", max_length=10000)
    tags: list[str] = Field(default_factory=list, max_length=50)
    query: str = ""


class Comparison(StrictModel):
    dataset_ids: list[str] = Field(min_length=2, max_length=5)


class Rename(StrictModel):
    name: str = Field(min_length=1, max_length=200)


class Correction(StrictModel):
    category: str | None = Field(default=None, max_length=200)
    wave: str | None = Field(default=None, max_length=200)
    respondent: str | None = Field(default=None, max_length=200)


class CodebookMapping(StrictModel):
    codebook_id: str
    entry_index: int = Field(ge=0)
    variable_id: str
    confirmed: bool
