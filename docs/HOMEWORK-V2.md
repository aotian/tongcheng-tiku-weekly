# 作业 v2

两个工具都使用当前教师会话，每次操作一份作业。ID 取自已选班级、作业和该作业的学生名单。

| 工具 | 必填参数 | 可选参数 |
| --- | --- | --- |
| `tiku_weekly_homework_delete` | `classId, homeworkId` | `confirm` |
| `tiku_weekly_homework_reset` | `classId, homeworkId, studentId` | `confirm, reason` |

省略 `confirm` 或传布尔值 `false` 获取预演。删除预演展示标题、班级、范围、人数、截止时间、状态、题数、总分、已提交人数、关联课次任务和风险。重置预演展示学生姓名、状态、提交时间、得分、已作答题数。若 `has_submission: false`，无需重置。

老师确认后，沿用原参数并传布尔值 `confirm: true`。软删会先撤回关联已发布课次任务，并撤回群卡片；已交作答保留。重置只清理目标学生在本作业上的作答和评分。重复执行返回 `idempotent: true`。

| 错误码 | 处理方式 |
| --- | --- |
| `NO_CLASS` | 先选择班级 |
| `NOT_FOUND` | 刷新作业或学生名单 |
| `FORBIDDEN` | 核对当前教师、班级和作业归属 |
| `TASK_CHAIN_CONFLICT` | 刷新任务链，重新预演；仅用于后台明确返回的冲突 |
| `BAD_REQUEST` | 检查单个 UUID 和布尔确认值 |
| `NO_SESSION` | 检查 DSH 当前童澄会话 |

删除预演与确认分别请求 `DELETE /api/teacher/homework-v2/{id}?dry_run=1&class_id={classId}` 和 `?confirm=1&class_id={classId}`。重置请求 `POST /api/teacher/homework-v2/{id}/students/{studentId}/reset`，JSON 使用 `class_id` 和 `confirm`，确认时可附 `reason`。
