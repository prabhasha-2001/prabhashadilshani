"""Hands-on lab request/response schemas."""
from marshmallow import Schema, fields, validate, validates_schema, ValidationError


class HandsOnLabPlatformSchema(Schema):
    name = fields.Str(
        required=True, validate=validate.Length(min=2, max=150)
    )
    website_url = fields.Str(
        allow_none=True, validate=validate.Length(max=500)
    )
    logo_url = fields.Str(
        allow_none=True, validate=validate.Length(max=500)
    )
    description = fields.Str(allow_none=True)
    is_active = fields.Bool(load_default=True)
    display_order = fields.Int(load_default=0)


class HandsOnLabSchema(Schema):
    name = fields.Str(required=True, validate=validate.Length(min=2, max=255))
    platform_id = fields.Int(allow_none=True)
    category = fields.Str(allow_none=True, validate=validate.Length(max=150))
    difficulty = fields.Str(
        load_default="beginner",
        validate=validate.OneOf(["beginner", "easy", "medium", "hard"]),
    )
    short_description = fields.Str(
        allow_none=True, validate=validate.Length(max=500)
    )
    detailed_description = fields.Str(allow_none=True)
    skills_practised = fields.List(fields.Str(), load_default=list)
    completion_date = fields.Date(allow_none=True)
    lab_url = fields.Str(
        allow_none=True, validate=validate.Length(max=500)
    )
    proof_url = fields.Str(
        allow_none=True, validate=validate.Length(max=500)
    )
    screenshot_url = fields.Str(
        allow_none=True, validate=validate.Length(max=500)
    )
    featured = fields.Bool(load_default=False)
    status = fields.Str(
        load_default="draft",
        validate=validate.OneOf(["draft", "published"]),
    )
    display_order = fields.Int(load_default=0)

    @validates_schema
    def _validate_urls(self, data, **kwargs):
        for field_name in ("lab_url", "proof_url"):
            value = data.get(field_name)
            if value and not value.startswith(("http://", "https://")):
                raise ValidationError(
                    {field_name: "URL must start with http:// or https://"}
                )
