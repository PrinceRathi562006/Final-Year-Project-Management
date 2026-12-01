import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { axiosInstance } from "../../lib/axios";

const errorMessage = (error, fallback) => error.response?.data?.message || fallback;

export const fetchStudentMeetings = createAsyncThunk("meeting/studentList", async (_, thunkAPI) => {
  try { const response = await axiosInstance.get("/student/meetings"); return response.data.data?.meetings || []; }
  catch (error) { return thunkAPI.rejectWithValue(errorMessage(error, "Could not load meeting requests.")); }
});
export const requestStudentMeeting = createAsyncThunk("meeting/request", async (data, thunkAPI) => {
  try { const response = await axiosInstance.post("/student/meetings", data); return response.data.data?.request; }
  catch (error) { return thunkAPI.rejectWithValue(errorMessage(error, "Could not request a meeting.")); }
});
export const respondToTeacherMeeting = createAsyncThunk("meeting/studentRespond", async ({ meetingId, action, responseMessage = "" }, thunkAPI) => {
  try { const response = await axiosInstance.patch(`/student/meetings/${encodeURIComponent(meetingId)}`, { action, responseMessage }); return response.data.data?.meeting; }
  catch (error) { return thunkAPI.rejectWithValue(errorMessage(error, "Could not respond to the meeting invitation.")); }
});
export const fetchTeacherMeetings = createAsyncThunk("meeting/teacherList", async (_, thunkAPI) => {
  try { const response = await axiosInstance.get("/teacher/meetings"); return response.data.data?.meetings || []; }
  catch (error) { return thunkAPI.rejectWithValue(errorMessage(error, "Could not load meeting requests.")); }
});
export const createTeacherMeetingRequest = createAsyncThunk("meeting/teacherCreate", async (data, thunkAPI) => {
  try { const response = await axiosInstance.post("/teacher/meetings", data); return response.data.data?.meeting; }
  catch (error) { return thunkAPI.rejectWithValue(errorMessage(error, "Could not send the meeting invitation.")); }
});
export const respondToMeeting = createAsyncThunk("meeting/respond", async ({ meetingId, action, responseMessage = "" }, thunkAPI) => {
  try { const response = await axiosInstance.patch(`/teacher/meetings/${encodeURIComponent(meetingId)}`, { action, responseMessage }); return response.data.data?.meeting; }
  catch (error) { return thunkAPI.rejectWithValue(errorMessage(error, "Could not update meeting request.")); }
});

const meetingSlice = createSlice({
  name: "meeting",
  initialState: { studentMeetings: [], teacherMeetings: [], loading: false, saving: false, actingId: null, error: null },
  reducers: {},
  extraReducers: (builder) => builder
    .addCase(fetchStudentMeetings.pending, (state) => { state.loading = true; state.error = null; })
    .addCase(fetchStudentMeetings.fulfilled, (state, action) => { state.loading = false; state.studentMeetings = action.payload; })
    .addCase(fetchStudentMeetings.rejected, (state, action) => { state.loading = false; state.error = action.payload || "Could not load meeting requests."; })
    .addCase(requestStudentMeeting.pending, (state) => { state.saving = true; state.error = null; })
    .addCase(requestStudentMeeting.fulfilled, (state, action) => { state.saving = false; state.studentMeetings.unshift(action.payload); })
    .addCase(requestStudentMeeting.rejected, (state, action) => { state.saving = false; state.error = action.payload || "Could not request a meeting."; })
    .addCase(respondToTeacherMeeting.pending, (state, action) => { state.actingId = action.meta.arg.meetingId; state.error = null; })
    .addCase(respondToTeacherMeeting.fulfilled, (state, action) => { state.actingId = null; state.studentMeetings = state.studentMeetings.map((meeting) => meeting._id === action.payload._id ? action.payload : meeting); })
    .addCase(respondToTeacherMeeting.rejected, (state, action) => { state.actingId = null; state.error = action.payload || "Could not respond to the invitation."; })
    .addCase(fetchTeacherMeetings.pending, (state) => { state.loading = true; state.error = null; })
    .addCase(fetchTeacherMeetings.fulfilled, (state, action) => { state.loading = false; state.teacherMeetings = action.payload; })
    .addCase(fetchTeacherMeetings.rejected, (state, action) => { state.loading = false; state.error = action.payload || "Could not load meeting requests."; })
    .addCase(createTeacherMeetingRequest.pending, (state) => { state.saving = true; state.error = null; })
    .addCase(createTeacherMeetingRequest.fulfilled, (state, action) => { state.saving = false; state.teacherMeetings.unshift(action.payload); })
    .addCase(createTeacherMeetingRequest.rejected, (state, action) => { state.saving = false; state.error = action.payload || "Could not send the meeting invitation."; })
    .addCase(respondToMeeting.pending, (state, action) => { state.actingId = action.meta.arg.meetingId; state.error = null; })
    .addCase(respondToMeeting.fulfilled, (state, action) => { state.actingId = null; state.teacherMeetings = state.teacherMeetings.map((meeting) => meeting._id === action.payload._id ? action.payload : meeting); })
    .addCase(respondToMeeting.rejected, (state, action) => { state.actingId = null; state.error = action.payload || "Could not update meeting request."; }),
});

export default meetingSlice.reducer;
