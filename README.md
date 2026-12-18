# ACE-Step Studio

Chat UI for the open-weight ACE-Step 1.5 music model.

The page is static. The model and the T4 GPU stay on Kaggle:

https://www.kaggle.com/code/ujjwalprakashjha/ace-step-1-5-music-generation/edit

## Use

1. Start the Kaggle notebook on a T4 GPU.
2. Run `kaggle/backend.py` with the ACE-Step virtualenv.
3. Copy the `gradio.live` URL into Settings.
4. Send a prompt, or attach audio you have the rights to use, or a lyrics file.

Settings lists every adjustable generation weight and says what moving it does. The four checkpoint files are listed separately because they are loaded weights, not sliders.

ACE-Step has no hosted restriction filter and no weight that turns one off. The creative-freedom controls change how closely the model follows the prompt or an uploaded track. They do not clone a singer or grant rights to a commercial recording.

## GPU buttons

GPU on and GPU off open the Kaggle notebook. A public page must not contain a Kaggle API token.

On Vercel, the same buttons can call `/api/gpu` if these server secrets are set:

- `KAGGLE_USERNAME`
- `KAGGLE_KEY`

or `KAGGLE_API_TOKEN`.

Kaggle's public status API does not always return a session id. If stop cannot cancel the session, the button opens the notebook so the session can be stopped there.

## Deploy

GitHub Pages can host the chat page.

Vercel can host the chat page and the GPU API. Import this repo, then add the Kaggle secrets in the Vercel project settings.
