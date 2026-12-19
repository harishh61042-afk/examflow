from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str = "sqlite:///./examflow.db"
    scheduler_time_limit_seconds: float = 3.0
    scheduler_workers: int = 1
    admin_api_token: str = ""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
