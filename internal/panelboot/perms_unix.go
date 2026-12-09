//go:build unix

package panelboot

import (
	"io/fs"
	"os"
	"os/user"
	"strconv"
)

func secureData(dir string) error {
	if dir == "" || dir == "." || dir == "/" {
		return nil
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return err
	}
	defer root.Close()
	_ = root.Chmod(".", 0o700) // #nosec G302 -- directory must be executable for owner
	_ = root.Chmod("vpshub.db", 0o600)
	if os.Geteuid() != 0 {
		return nil
	}
	u, err := user.Lookup("vpshub")
	if err != nil {
		return nil
	}
	uid, err := strconv.Atoi(u.Uid)
	if err != nil {
		return nil
	}
	gid, err := strconv.Atoi(u.Gid)
	if err != nil {
		return nil
	}
	return fs.WalkDir(root.FS(), ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		return root.Lchown(p, uid, gid)
	})
}
